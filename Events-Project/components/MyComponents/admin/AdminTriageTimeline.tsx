"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Loader2 } from "lucide-react";
import { TriageTimelineView } from "@/components/MyComponents/triage/TriageTimelineView";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TriageTimeline } from "@/types/triage";

type State = { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "ready"; timeline: TriageTimeline };

const unavailable = "Não foi possível carregar o passo a passo agora.";
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const areStrings = (value: Record<string, unknown>, fields: string[]) => fields.every((field) => typeof value[field] === "string");

function isEntry(value: unknown): boolean {
  if (!isRecord(value) || !areStrings(value, ["id", "at", "title", "by"])) return false;
  if (value.kind === "action") return value.note === null || typeof value.note === "string";
  return value.kind === "triage" && areStrings(value, ["outcome", "summary"]) && typeof value.detailed === "boolean" && typeof value.aiUsed === "boolean" && Array.isArray(value.steps)
    && value.steps.every((step: unknown) => isRecord(step) && areStrings(step, ["id", "label", "description", "status"]) && Array.isArray(step.messages) && step.messages.every((message: unknown) => typeof message === "string"));
}

function isTimeline(value: unknown): value is TriageTimeline {
  return isRecord(value) && isRecord(value.event) && areStrings(value.event, ["id", "name"]) && typeof value.viewer === "string"
    && isRecord(value.current) && areStrings(value.current, ["status", "label", "detail", "waitingFor"])
    && Array.isArray(value.entries) && value.entries.every(isEntry);
}

/** Collapsed by default: loads on the first open and again when the event changes state. */
export function AdminTriageTimeline({ eventId, revision }: { eventId: string; revision: string }) {
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ status: "idle" });
  const [retry, setRetry] = useState(0);
  const loaded = useRef("");
  const key = `${eventId}|${revision}`;

  useEffect(() => {
    if (!open || loaded.current === key) return;
    const controller = new AbortController();
    setState({ status: "loading" });
    const load = async () => {
      try {
        const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/triage`, { signal: controller.signal, cache: "no-store" });
        const data: unknown = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (response.ok && isRecord(data) && isTimeline(data.timeline)) {
          loaded.current = key;
          setState({ status: "ready", timeline: data.timeline });
          return;
        }
        setState({ status: "error", message: !response.ok && isRecord(data) && typeof data.message === "string" ? data.message : unavailable });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error", message: unavailable });
      }
    };
    void load();
    return () => controller.abort();
  }, [open, key, eventId, retry]);

  return <section aria-label="Passo a passo da triagem" className="rounded-2xl border border-border bg-card/70">
    <h3><button type="button" aria-expanded={open} aria-controls={`${ids}-panel`} onClick={() => setOpen((value) => !value)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl px-3 text-left text-sm font-semibold hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Passo a passo da triagem<ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" /></button></h3>
    <div id={`${ids}-panel`} hidden={!open} className="space-y-3 px-3 pb-3">
      {state.status === "loading" && <p role="status" className="flex items-center gap-2 py-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Carregando o passo a passo…</p>}
      {state.status === "error" && <div role="alert" className="space-y-2 py-1"><p className="text-sm text-destructive">{state.message}</p><Button type="button" variant="outline" size="sm" onClick={() => setRetry((value) => value + 1)}>Tentar novamente</Button></div>}
      {state.status === "ready" && <TriageTimelineView timeline={state.timeline} compact />}
      <Link href={`/eventos/${encodeURIComponent(eventId)}/triagem`} className="inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Abrir página completa →</Link>
    </div>
  </section>;
}
