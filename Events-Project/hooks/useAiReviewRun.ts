"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AiReviewMessage, AiReviewResult, TriageRecordItem } from "@/types/triage";

export const AI_REVIEW_URL = "/api/admin/events/ai-review";
/** Two at a time: quick enough for a queue and gentle with the free-tier rate limit. */
const CONCURRENCY = 2;
const failure = "Não foi possível validar agora. Tente novamente.";

export type AiReviewDone = Extract<AiReviewMessage, { type: "done" }>;
export type AiReviewRun = {
  status: "idle" | "running" | "stopping" | "finished";
  total: number;
  /** Events with a final answer from the server, including failures. */
  done: number;
  tally: Record<AiReviewResult, number>;
  failed: number;
  /** Why the run paused before the end, if it did. */
  message: string;
  /** Steps already confirmed for each event being checked now. */
  active: ReadonlyMap<string, TriageRecordItem[]>;
};

const emptyTally: Record<AiReviewResult, number> = { approved: 0, check: 0, risk: 0, expired: 0 };
const idle: AiReviewRun = { status: "idle", total: 0, done: 0, tally: emptyTally, failed: 0, message: "", active: new Map() };

function parseMessage(line: string): AiReviewMessage | null {
  try {
    const value = JSON.parse(line) as AiReviewMessage;
    return value && (value.type === "step" || value.type === "done" || value.type === "error") ? value : null;
  } catch { return null; }
}

/** Reads one event's NDJSON stream. Resolves to the final message. */
async function reviewEvent(eventId: string, signal: AbortSignal, onStep: (item: TriageRecordItem) => void): Promise<Exclude<AiReviewMessage, { type: "step" }>> {
  const response = await fetch(AI_REVIEW_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "review", eventId }), signal, cache: "no-store" });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null) as { message?: unknown } | null;
    return { type: "error", stop: true, message: typeof data?.message === "string" ? data.message : failure };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let final: Exclude<AiReviewMessage, { type: "step" }> | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    pending += decoder.decode(value, { stream: !done });
    const lines = pending.split("\n");
    pending = done ? "" : lines.pop() ?? "";
    for (const line of lines) {
      const message = line.trim() ? parseMessage(line) : null;
      if (message?.type === "step") onStep(message.item);
      else if (message) final = message;
    }
    if (done) break;
  }
  return final ?? { type: "error", stop: false, message: failure };
}

export function useAiReviewRun(onDone: (eventId: string, result: AiReviewDone) => void) {
  const [run, setRun] = useState<AiReviewRun>(idle);
  const controller = useRef<AbortController | null>(null);
  const stopping = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  useEffect(() => () => { stopping.current = true; controller.current?.abort(); controller.current = null; }, []);

  const start = useCallback(async (eventIds: string[]) => {
    const queue = Array.from(new Set(eventIds));
    if (!queue.length || controller.current) return;
    const current = new AbortController();
    controller.current = current;
    stopping.current = false;
    setRun({ ...idle, status: "running", total: queue.length });
    const setActive = (id: string, change: (steps: TriageRecordItem[]) => TriageRecordItem[] | null) => setRun(state => {
      const active = new Map(state.active);
      const next = change(active.get(id) ?? []);
      if (next) active.set(id, next); else active.delete(id);
      return { ...state, active };
    });
    let next = 0;
    const worker = async () => {
      while (next < queue.length && !stopping.current) {
        const id = queue[next++];
        setActive(id, () => []);
        let final: Exclude<AiReviewMessage, { type: "step" }>;
        try { final = await reviewEvent(id, current.signal, item => setActive(id, steps => [...steps, item])); }
        catch { final = { type: "error", stop: false, message: failure }; }
        if (current.signal.aborted) return;
        if (final.type === "done") onDoneRef.current(id, final);
        const outcome = final;
        if (outcome.type === "error" && outcome.stop) stopping.current = true;
        setRun(state => {
          const active = new Map(state.active);
          active.delete(id);
          if (outcome.type === "done") return { ...state, active, done: state.done + 1, tally: { ...state.tally, [outcome.result]: state.tally[outcome.result] + 1 } };
          // A pause is not a failure of this event: it stays waiting for the next run.
          if (outcome.stop) return { ...state, active, status: "stopping", message: outcome.message };
          return { ...state, active, done: state.done + 1, failed: state.failed + 1 };
        });
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (current.signal.aborted) return;
    controller.current = null;
    setRun(state => ({ ...state, status: "finished", active: new Map(), message: state.message || (state.done < state.total ? "Validação parada. O que já foi conferido ficou salvo." : "") }));
  }, []);

  /** Lets the events in progress finish and starts no other. */
  const stop = useCallback(() => {
    stopping.current = true;
    setRun(state => state.status === "running" ? { ...state, status: "stopping" } : state);
  }, []);

  return { run, start, stop };
}
