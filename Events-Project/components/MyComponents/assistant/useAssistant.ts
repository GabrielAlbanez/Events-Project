"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantConfirmRequest, AssistantMessage } from "@/types/assistant";
import { deadlineOf, describeResult, readMessages, requestOf, stateOf, texts, type Ask, type Item, type NewItem, type ProposalStatus } from "./conversation";

const JSON_HEADERS = { "Content-Type": "application/json" };
/** A little more than the 60 s of the routes: a stuck network never leaves Mira thinking. */
const CLIENT_TIMEOUT_MS = 65_000;
/** Refused by a rule: the same request again gets the same answer. */
const NO_RETRY = new Set([400, 401, 403, 404, 429]);

async function messageOf(response: Response): Promise<string | null> {
  const data: unknown = await response.json().catch(() => null);
  return data && typeof data === "object" && "message" in data && typeof data.message === "string" ? data.message : null;
}

/**
 * The conversation lives in this page only: nothing is stored, and the server keeps no conversation.
 * `onNavigate` runs after the answer, when Mira opened an admin page.
 */
export function useAssistant(onNavigate: (href: string) => void) {
  const [items, setItems] = useState<Item[]>([]);
  const [thinking, setThinking] = useState(false);
  const current = useRef<Item[]>([]);
  const nextId = useRef(1);
  const controller = useRef<AbortController | null>(null);
  const navigate = useRef(onNavigate);
  useEffect(() => { navigate.current = onNavigate; }, [onNavigate]);
  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, []);

  const update = useCallback((change: (items: Item[]) => Item[]) => { current.current = change(current.current); setItems(current.current); }, []);
  const add = useCallback((item: NewItem) => {
    const id = nextId.current++;
    update(all => [...all, { ...item, id } as Item]);
    return id;
  }, [update]);
  const setProposal = useCallback((id: number, status: ProposalStatus, note?: string) => {
    update(all => all.map(item => item.id === id && item.kind === "proposal" ? { ...item, status, note } : item));
  }, [update]);

  const ask = useCallback(async (request: Ask) => {
    // One request at a time: a second tap while Mira thinks is ignored.
    if (controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    const body = JSON.stringify(requestOf(request, current.current));
    const asked = add({ kind: "admin", text: request.kind === "talk" ? request.text : request.label });
    setThinking(true);

    const fail = (text: string, retry: boolean) => {
      update(all => all.map(item => item.id === asked && item.kind === "admin" ? { ...item, failed: true } : item));
      add({ kind: "error", text, ...(retry ? { retry: request } : {}) });
    };
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; abort.abort(); }, CLIENT_TIMEOUT_MS);
    try {
      const response = await fetch("/api/admin/assistant", { method: "POST", headers: JSON_HEADERS, body, signal: abort.signal });
      if (!response.ok || !response.body) { fail(await messageOf(response) ?? texts.down, !NO_RETRY.has(response.status)); return; }

      const receivedAt = Date.now();
      let ended = false, failed = false, href = "";
      await readMessages(response.body, (message: AssistantMessage) => {
        if (ended) return;
        if (message.type === "tool") {
          if (request.kind === "tool") { add({ kind: "mira", text: describeResult(message, request.params) }); ended = true; }
          add({ kind: "tool", message });
          if (message.name === "navigate_admin" && message.result.status === "ok" && "href" in message.result.data) href = message.result.data.href;
          return;
        }
        ended = true;
        if (message.type === "error") { failed = true; fail(message.message, true); return; }
        if (message.type !== "proposal") { add({ kind: "mira", text: message.text }); return; }
        const { proposal } = message;
        // Only the newest request can be confirmed.
        update(all => all.map(item => item.kind === "proposal" && item.status === "pending" ? { ...item, status: "replaced", note: texts.replaced } : item));
        add({ kind: "proposal", proposal, status: "pending", deadline: deadlineOf(proposal.expiresAt, response.headers.get("Date"), receivedAt) });
      });
      if (!ended) fail(texts.cut, true);
      else if (href && !failed) navigate.current(href);
    } catch {
      // Leaving the page aborts in silence.
      if (!abort.signal.aborted || timedOut) fail(texts.offline, true);
    } finally {
      window.clearTimeout(timer);
      if (controller.current === abort) { controller.current = null; setThinking(false); }
    }
  }, [add, update]);

  /** `via` tells the log how the admin confirmed. Sends once: whatever comes back closes the card. */
  const confirm = useCallback(async (id: number, via: AssistantConfirmRequest["via"] = "button") => {
    const item = current.current.find(entry => entry.id === id);
    if (item?.kind !== "proposal" || item.status !== "pending") return;
    if (Date.now() >= item.deadline) { setProposal(id, "expired", texts.expired); return; }
    setProposal(id, "confirming");
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), CLIENT_TIMEOUT_MS);
    try {
      const body: AssistantConfirmRequest = { actionId: item.proposal.actionId, via };
      const response = await fetch("/api/admin/assistant/confirm", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body), signal: abort.signal });
      const message = await messageOf(response);
      if (response.status === 410) setProposal(id, "expired", texts.expired);
      else setProposal(id, response.ok && message ? "done" : "failed", message ?? texts.notSure);
    } catch { setProposal(id, "failed", texts.notSure); }
    finally { window.clearTimeout(timer); }
  }, [setProposal]);

  const dismiss = useCallback((id: number, status: "cancelled" | "expired") => {
    const item = current.current.find(entry => entry.id === id);
    if (item?.kind === "proposal" && item.status === "pending") setProposal(id, status, texts[status]);
  }, [setProposal]);

  return { items, thinking, state: stateOf(items, thinking), ask, confirm, dismiss };
}
