"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { describeResult, partialAnswer, type ShownResult } from "@/lib/assistant/describe";
import { goesOn, saidYes } from "@/lib/assistant/order";
import type { AssistantConfirmation, AssistantConfirmRequest, AssistantMessage, AssistantProposal, PlanProgress } from "@/types/assistant";
import { deadlineOf, firstProgress, isEventProposal, knownEvents, lastPlan, lostProgress, readConfirmation, readMessages, readScreen, requestOf, resumedProgress, stateOf, texts, type Ask, type Item, type NewItem, type ProposalStatus } from "./conversation";
import { changeConversation, DECIDED_EVENT, readConversation, shouldAskForPlan, watchConversation, type DecidedEvent } from "./kept";

const JSON_HEADERS = { "Content-Type": "application/json" };
/** A little more than the 60 s of the routes: a stuck network never leaves Mira thinking. */
const CLIENT_TIMEOUT_MS = 65_000;
/** Refused by a rule: the same request again gets the same answer. */
const NO_RETRY = new Set([400, 401, 403, 404, 429]);

const textIn = (data: unknown, key: string): string | null => {
  const value: unknown = data && typeof data === "object" ? (data as Record<string, unknown>)[key] : null;
  return typeof value === "string" ? value : null;
};
const messageOf = async (response: Response) => textIn(await response.json().catch(() => null), "message");

type Reply = { status: number; answer: AssistantConfirmation | null; message: string | null; code: string | null; serverDate: string | null; at: number };
/** One request to the only route that changes something. It never throws: null means that nobody knows what happened. */
async function send(body: AssistantConfirmRequest): Promise<Reply | null> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), CLIENT_TIMEOUT_MS);
  try {
    const response = await fetch("/api/admin/assistant/confirm", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body), signal: abort.signal });
    const at = Date.now(), data: unknown = await response.json().catch(() => null);
    return { status: response.status, answer: response.ok ? readConfirmation(data) : null, message: textIn(data, "message"), code: textIn(data, "code"), serverDate: response.headers.get("Date"), at };
  } catch { return null; }
  finally { window.clearTimeout(timer); }
}
/** Nobody knows, the server failed, or the step before this one is still running: the same plan can go on. */
const canGoOn = (reply: Reply | null) => !reply || reply.status === 429 || reply.status >= 500 || reply.status === 200 || reply.code === "running";
const tellPage = (detail: DecidedEvent["detail"]) => window.dispatchEvent(new CustomEvent(DECIDED_EVENT, { detail }) satisfies DecidedEvent);

/**
 * The conversation lives in the memory of this tab (kept.ts): nothing is stored, and the server keeps no conversation.
 * An answer that arrives while the admin changes page still enters it. `onNavigate` runs after the answer, when Mira
 * opened an admin page and this screen is still there.
 */
export function useAssistant(onNavigate: (href: string) => void) {
  const { items, thinking } = useSyncExternalStore(watchConversation, readConversation, readConversation);
  const navigate = useRef(onNavigate);
  useEffect(() => { navigate.current = onNavigate; return () => { navigate.current = () => {}; }; }, [onNavigate]);

  const update = useCallback((change: (items: Item[]) => Item[]) => changeConversation({ items: change(readConversation().items) }), []);
  const add = useCallback((item: NewItem) => {
    const id = (readConversation().items.at(-1)?.id ?? 0) + 1;
    update(all => [...all, { ...item, id } as Item]);
    return id;
  }, [update]);
  const setProposal = useCallback((id: number, status: ProposalStatus, note?: string) => {
    update(all => all.map(item => item.id === id && item.kind === "proposal" ? { ...item, status, note } : item));
  }, [update]);

  /** Only the newest request can be confirmed. */
  const propose = useCallback((proposal: AssistantProposal, serverDate: string | null, receivedAt: number) => {
    update(all => all.map(item => item.kind === "proposal" && item.status === "pending" ? { ...item, status: "replaced", note: texts.replaced } : item));
    add({ kind: "proposal", proposal, status: "pending", deadline: deadlineOf(proposal.expiresAt, serverDate, receivedAt) });
  }, [add, update]);
  const setPlan = useCallback((id: number, progress: PlanProgress, busy = progress.running) => {
    update(all => all.map(item => item.id === id && item.kind === "plan" ? { ...item, progress, busy } : item));
  }, [update]);

  const ask = useCallback(async (request: Ask) => {
    // One request at a time: a second tap while Mira thinks is ignored.
    if (readConversation().thinking) return;
    const abort = new AbortController();
    const body = JSON.stringify(requestOf(request, readConversation().items, readScreen()));
    const asked = add({ kind: "admin", text: request.kind === "talk" ? request.text : request.label });
    changeConversation({ thinking: true });

    const fail = (text: string, retry: boolean) => {
      update(all => all.map(item => item.id === asked && item.kind === "admin" ? { ...item, failed: true } : item));
      add({ kind: "error", text, ...(retry ? { retry: request } : {}) });
    };
    /** Results of a sentence that are already on the screen: a failure after them is not an error for the admin. */
    const shown: ShownResult[] = [];
    const stop = (text: string) => {
      if (request.kind === "talk" && shown.length) add({ kind: "mira", text: partialAnswer(request.text, shown) });
      else fail(text, true);
    };
    let ended = false;
    const timer = window.setTimeout(() => abort.abort(), CLIENT_TIMEOUT_MS);
    try {
      const response = await fetch("/api/admin/assistant", { method: "POST", headers: JSON_HEADERS, body, signal: abort.signal });
      if (!response.ok || !response.body) { fail(await messageOf(response) ?? texts.down, !NO_RETRY.has(response.status)); return; }

      const receivedAt = Date.now();
      let href = "";
      await readMessages(response.body, (message: AssistantMessage) => {
        if (ended) return;
        if (message.type === "tool") {
          if (request.kind === "tool") { add({ kind: "mira", text: describeResult(message, request.params) }); ended = true; }
          add({ kind: "tool", message });
          shown.push({ message });
          if (message.name === "navigate_admin" && message.result.status === "ok" && "href" in message.result.data) href = message.result.data.href;
          return;
        }
        ended = true;
        if (message.type === "error") { stop(message.message); return; }
        if (message.type !== "proposal") { add({ kind: "mira", text: message.text }); return; }
        propose(message.proposal, response.headers.get("Date"), receivedAt);
      });
      if (!ended) stop(texts.cut);
      if (href) navigate.current(href);
    } catch { if (!ended) stop(texts.offline); }
    finally {
      window.clearTimeout(timer);
      changeConversation({ thinking: false });
    }
  }, [add, propose, update]);

  /** One request per step, until the server says that the plan ended. It goes on while the window of Mira is closed. */
  const follow = useCallback(async (id: number) => {
    for (;;) {
      const item = readConversation().items.find(entry => entry.id === id);
      if (item?.kind !== "plan" || !item.progress.running) return;
      const reply = await send({ actionId: item.actionId, step: "next" });
      if (reply?.answer?.status === "plan") setPlan(id, reply.answer.progress);
      else setPlan(id, lostProgress(item.progress, reply?.message ?? texts.planLost, canGoOn(reply)));
      if (reply?.answer?.status === "plan" && !reply.answer.progress.running) tellPage({});
    }
  }, [setPlan]);

  /** `via` tells the log how the admin confirmed. Sends once: whatever comes back closes the card. */
  const confirm = useCallback(async (id: number, via: "voice" | "button" = "button") => {
    const item = readConversation().items.find(entry => entry.id === id);
    if (item?.kind !== "proposal" || item.status !== "pending") return;
    if (Date.now() >= item.deadline) { setProposal(id, "expired", texts.expired); return; }
    setProposal(id, "confirming");
    const { proposal } = item;
    const reply = await send({ actionId: proposal.actionId, via });
    if (reply?.status === 410) { setProposal(id, "expired", texts.expired); return; }
    if (isEventProposal(proposal)) {
      const done = reply?.answer?.status === "executed";
      setProposal(id, done ? "done" : "failed", (done && reply.answer?.status === "executed" ? reply.answer.message : reply?.message) ?? texts.notSure);
      if (reply?.status === 200) tellPage(proposal.tool === "propose_approve" ? { validatedEventIds: [proposal.event.id] } : {});
      return;
    }
    const answer = reply?.answer?.status === "plan" ? reply.answer : null;
    if (!answer && !canGoOn(reply)) { setProposal(id, "failed", reply?.message ?? texts.planLost); return; }
    // From here the card is the plan. Without an answer the server may still be searching: the admin can ask it to go on.
    const progress = answer?.progress ?? lostProgress(firstProgress(proposal), texts.planLost, true);
    // The older plans have nothing left to offer: this one took their place.
    update(all => all.map(entry => entry.id === id ? { id, kind: "plan", actionId: proposal.actionId, progress, busy: progress.running }
      : entry.kind === "plan" && entry.progress.offer?.step === "again" ? { ...entry, progress: { ...entry.progress, offer: undefined } } : entry));
    if (answer) tellPage({});
    await follow(id);
  }, [follow, setProposal, update]);

  const dismiss = useCallback((id: number, status: "cancelled" | "expired") => {
    const item = readConversation().items.find(entry => entry.id === id);
    if (item?.kind !== "proposal" || item.status !== "pending") return;
    setProposal(id, status, texts[status]);
    // Closes the line of the log now. Without an answer it expires by itself.
    if (status === "cancelled" && !isEventProposal(item.proposal)) void send({ actionId: item.proposal.actionId, step: "cancel" });
  }, [setProposal]);

  /** The button under a plan that stopped: go on with it, prepare what is missing as a new card, or leave it. */
  const goOn = useCallback(async (id: number, choice: "accept" | "leave") => {
    const item = readConversation().items.find(entry => entry.id === id);
    if (item?.kind !== "plan" || item.busy || !item.progress.offer) return;
    const { actionId, progress } = item, { offer, ...ended } = progress;
    if (choice === "leave") {
      setPlan(id, { ...ended, summary: { missing: texts.planGivenUp } });
      await send({ actionId, step: "cancel" });
      return;
    }
    if (offer?.step === "next") { setPlan(id, resumedProgress(progress)); await follow(id); return; }
    setPlan(id, progress, true);
    const reply = await send({ actionId, step: "again" });
    if (reply?.answer?.status === "proposal") {
      setPlan(id, ended);
      propose(reply.answer.proposal, reply.serverDate, reply.at);
      return;
    }
    setPlan(id, canGoOn(reply) ? progress : ended);
    add({ kind: "error", text: reply?.message ?? texts.offline });
  }, [add, follow, propose, setPlan]);

  /** "Continue" about a plan that stopped in the middle is its button: the admin already confirmed it, and no AI is needed. */
  const talk = useCallback(async (request: Ask) => {
    const { items: all, thinking: busy } = readConversation(), plan = lastPlan(all);
    const goes = request.kind === "talk" && !busy && plan && !plan.busy && plan.progress.offer?.step === "next"
      ? goesOn(request.text) ?? (all.at(-1)?.id === plan.id && saidYes(request.text) ? "bare" : null) : null;
    if (!plan || !goes || request.kind !== "talk" || (goes !== "left" && knownEvents(all).length)) { await ask(request); return; }
    add({ kind: "admin", text: request.text });
    await goOn(plan.id, "accept");
  }, [add, ask, goOn]);

  /** The page was closed or reloaded in the middle of a plan: asks once, and says nothing when there is none. */
  const recover = useCallback(async () => {
    if (!shouldAskForPlan()) return;
    const reply = await send({ step: "last" });
    if (reply?.answer?.status !== "plan") return;
    const { actionId, progress } = reply.answer;
    if (!readConversation().items.some(item => item.kind === "plan" && item.actionId === actionId)) add({ kind: "plan", actionId, progress, busy: false });
  }, [add]);

  return { items, thinking, state: stateOf(items, thinking), ask: talk, confirm, dismiss, goOn, recover };
}
