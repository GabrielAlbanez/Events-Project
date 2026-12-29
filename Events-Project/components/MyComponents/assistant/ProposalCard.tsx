"use client";

import { useEffect, useState } from "react";
import { Check, CircleAlert, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EventFacts, EventPageLink } from "./EventCards";
import { PlanFacts, PlanLines } from "./PlanCard";
import { firstProgress, isEventProposal, type Item } from "./conversation";

type Proposal = Extract<Item, { kind: "proposal" }>;

/** Seconds left. Always read from the clock, because a phone stops timers while the screen is off. */
function useSecondsLeft(deadline: number, active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [active]);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

const titles = { propose_approve: "Aprovar evento", propose_request_changes: "Pedir correção" } as const;
const actions = { propose_approve: "Confirmar aprovação", propose_request_changes: "Confirmar pedido" } as const;

/** What will change, in the words of the server, and the only two answers. It closes itself when the two minutes end. */
export function ProposalCard({ item, onConfirm, onDismiss }: { item: Proposal; onConfirm: (id: number) => void; onDismiss: (id: number, status: "cancelled" | "expired") => void }) {
  const { id, proposal, status, deadline, note } = item;
  const left = useSecondsLeft(deadline, status === "pending");
  const waiting = status === "pending" || status === "confirming";
  const onEvent = isEventProposal(proposal);
  const title = onEvent ? titles[proposal.tool] : proposal.plan.title;

  useEffect(() => { if (status === "pending" && left === 0) onDismiss(id, "expired"); }, [id, left, onDismiss, status]);

  return <section aria-label={onEvent ? `${title}: ${proposal.event.name}` : title} data-proposal={status} className={cn("em-surface overflow-hidden", waiting && "border-primary/40")}>
    <div className="space-y-3.5 p-4 sm:p-5">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold text-brand"><span aria-hidden="true" className="h-[3px] w-[18px] rounded-full bg-cta" />{title}</h3>
        {status === "pending" && <p className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold tabular-nums text-muted-foreground">
          <Clock aria-hidden="true" className="h-3.5 w-3.5" />
          <span aria-hidden="true">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
          <span className="sr-only">Você tem 2 minutos para confirmar.</span>
        </p>}
      </div>
      {onEvent ? <>
        <EventFacts event={proposal.event} />
        {waiting && <p className="break-words text-sm leading-6">{proposal.text}</p>}
        {proposal.reason && !(waiting && proposal.text.includes(proposal.reason)) && <div className="em-tile px-3 py-2.5">
          <p className="text-xs font-semibold text-muted-foreground">O organizador vai ler:</p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-6">{proposal.reason}</p>
        </div>}
      </> : status === "confirming" ? <PlanLines lines={firstProgress(proposal).lines} /> : <PlanFacts proposal={proposal} waiting={waiting} />}
      {note && <p className="flex items-start gap-2 text-sm font-medium leading-6">
        {status === "done" ? <Check aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brand" />
          : status === "failed" ? <CircleAlert aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-destructive" />
            : <Clock aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 break-words">{note}</span>
      </p>}
      {onEvent && (status === "done" || status === "failed") && <EventPageLink event={proposal.event} />}
    </div>
    {waiting && <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 border-t border-border bg-muted/40 p-3 sm:px-5">
      <Button type="button" variant="outline" disabled={status === "confirming"} onClick={() => onDismiss(id, "cancelled")}>Cancelar</Button>
      <Button type="button" variant="cta" className="px-3" aria-disabled={status === "confirming"} aria-busy={status === "confirming"} onClick={() => onConfirm(id)}>
        {status === "confirming" && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{status === "confirming" ? onEvent ? "Confirmando…" : "Trabalhando…" : onEvent ? actions[proposal.tool] : "Confirmar"}
      </Button>
    </div>}
  </section>;
}
