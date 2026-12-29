"use client";

import { Check, Circle, CircleAlert, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AssistantPlanProposal, PlanProgress } from "@/types/assistant";
import { AdminLink } from "./EventCards";
import type { Item } from "./conversation";

/** What Mira will do after the confirmation, step by step, and what she will not do. */
export function PlanFacts({ proposal: { plan, effect }, waiting }: { proposal: AssistantPlanProposal; waiting: boolean }) {
  return <div className="space-y-3 text-sm leading-6">
    <ol className="space-y-2">
      {plan.steps.map((step, index) => <li key={index} className="flex items-start gap-2.5">
        <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold tabular-nums text-brand">{index + 1}</span>
        <span className="min-w-0 break-words font-medium">{step}</span>
      </li>)}
    </ol>
    {waiting && plan.notes.map(note => <p key={note} className="em-tile break-words px-3 py-2.5">{note}</p>)}
    {waiting && <p className="break-words text-muted-foreground">{effect}</p>}
  </div>;
}

const icons = {
  done: { Icon: Check, look: "text-brand", said: "Feito" },
  doing: { Icon: Loader2, look: "animate-spin text-brand motion-reduce:animate-none", said: "Em andamento" },
  waiting: { Icon: Circle, look: "text-muted-foreground", said: "Falta fazer" },
  failed: { Icon: CircleAlert, look: "text-muted-foreground", said: "Não terminou" },
} as const;

/** Every line and number comes from the server. A screen reader hears each change. */
export function PlanLines({ lines }: Pick<PlanProgress, "lines">) {
  return <ul role="status" className="space-y-1.5 text-sm font-medium leading-6">
    {lines.map(({ state, text }, index) => {
      const { Icon, look, said } = icons[state];
      return <li key={index} data-step={state} className={cn("flex items-start gap-2.5", state === "waiting" && "text-muted-foreground")}>
        <Icon aria-hidden="true" className={cn("mt-1 h-4 w-4 shrink-0", look)} />
        <span className="min-w-0 break-words tabular-nums"><span className="sr-only">{said}: </span>{text}</span>
      </li>;
    })}
  </ul>;
}

type Plan = Extract<Item, { kind: "plan" }>;
const parts = [["done", "Fiz"], ["missing", "Falta"], ["needed", "Precisa de você"]] as const;

/** A confirmed plan: how far it is, and at the end what was done, what is missing and what only the admin can do. */
export function PlanCard({ item, onGoOn, onNavigate }: { item: Plan; onGoOn: (id: number, choice: "accept" | "leave") => void; onNavigate: (href: string) => void }) {
  const { id, busy, progress: { running, lines, summary, offer } } = item;
  return <section aria-label="Andamento do pedido" data-plan={running ? "running" : "stopped"} className={cn("em-surface overflow-hidden", running && "border-primary/40")}>
    <div className="space-y-3.5 p-4 sm:p-5">
      <h3 className="flex min-h-6 items-center gap-2 text-[13px] font-semibold text-brand"><span aria-hidden="true" className="h-[3px] w-[18px] rounded-full bg-cta" />{running ? "Em andamento" : "Resultado"}</h3>
      <PlanLines lines={lines} />
      {summary && <dl className="space-y-2.5 border-t border-border pt-3.5 text-sm leading-6">
        {parts.map(([key, label]) => summary[key] && <div key={key}>
          <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
          <dd className="break-words">{summary[key]}</dd>
        </div>)}
      </dl>}
      {summary?.href && <AdminLink href={summary.href} label="Abrir fila de revisão" onNavigate={onNavigate} />}
    </div>
    {offer && <div className={cn("grid gap-2 border-t border-border bg-muted/40 p-3 sm:px-5", offer.step === "next" && "grid-cols-[auto_minmax(0,1fr)]")}>
      {offer.step === "next" && <Button type="button" variant="outline" aria-disabled={busy} onClick={() => onGoOn(id, "leave")}>Agora não</Button>}
      <Button type="button" variant="cta" className="px-3" aria-disabled={busy} aria-busy={busy} onClick={() => onGoOn(id, "accept")}>
        {busy && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{offer.label}
      </Button>
    </div>}
  </section>;
}
