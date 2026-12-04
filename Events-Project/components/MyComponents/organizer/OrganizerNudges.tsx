"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Eye, Sparkles, Ticket, Users } from "lucide-react";
import type { OrganizerNudges as Nudges } from "@/lib/services/organizerNudges";
import { cn } from "@/lib/utils";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: Nudges };

const count = (value: number) => new Intl.NumberFormat("pt-BR").format(value);
const linkClass = "inline-flex min-h-11 items-center gap-1.5 rounded-full font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function checklistItems(checklist: Nudges["checklist"]) {
  return [
    { done: checklist.createdEvent, title: "Cadastre seu primeiro evento", href: "/CriarEvento", action: "Criar evento" },
    { done: checklist.publishedEvent, title: "Publique um evento", href: "/CriarEvento", action: "Enviar para a triagem" },
    { done: checklist.connectedPayments, title: "Conecte o Mercado Pago para vender ingressos", href: "/myEvents/pagamentos", action: "Conectar pagamentos" },
    { done: checklist.promotedEvent, title: "Destaque um evento no topo da agenda", href: "/para-organizadores#destaque", action: "Ver como funciona" },
  ];
}

/**
 * Organizer to-dos and timely suggestions built only from real signals (GET /api/organizer/nudges):
 * first steps checklist, events already drawing visits, and events with a waitlist.
 * Renders nothing when there is nothing to suggest.
 */
export function OrganizerNudges() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async (signal?: AbortSignal) => {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/organizer/nudges", { credentials: "same-origin", cache: "no-store", signal });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : "Não foi possível carregar as sugestões agora.";
        setState({ status: "error", message });
        return;
      }
      setState({ status: "ready", data: body as Nudges });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setState({ status: "error", message: "Não foi possível carregar as sugestões agora." });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (state.status === "loading") {
    return <div role="status" aria-busy="true" className="h-24 animate-pulse rounded-[22px] border bg-card motion-reduce:animate-none"><span className="sr-only">Carregando sugestões para seus eventos...</span></div>;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border bg-card px-5 py-3 text-sm">
        <p className="text-muted-foreground">{state.message}</p>
        <button type="button" onClick={() => void load()} className={linkClass}>Tentar novamente</button>
      </div>
    );
  }

  const { checklist, promote, tickets } = state.data;
  const items = checklistItems(checklist);
  const done = items.filter((item) => item.done).length;
  const showChecklist = done < items.length;
  if (!showChecklist && promote.length === 0 && tickets.length === 0) return null;

  return (
    <section aria-labelledby="organizer-nudges-title" className="space-y-3">
      <h2 id="organizer-nudges-title" className="sr-only">Sugestões para seus eventos</h2>

      {promote.map((item) => (
        <article key={`promote-${item.eventId}`} className="flex flex-wrap items-center gap-4 rounded-[22px] border border-cta-foreground/10 bg-cta/15 p-4 shadow-[var(--em-shadow-card)] sm:p-5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-cta text-cta-foreground"><Eye className="size-5" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <p className="break-words font-semibold">{item.name} teve {count(item.views7d)} {item.views7d === 1 ? "visita" : "visitas"} nos últimos 7 dias</p>
            <p className="mt-0.5 text-sm text-muted-foreground">O público já está procurando. Com o destaque, ele sobe para o topo da agenda e ganha um pin maior no mapa.</p>
          </div>
          <Link href={`/myEvents/${encodeURIComponent(item.eventId)}/destaque`} className="em-btn em-btn-primary min-h-11"><Sparkles className="size-4" aria-hidden="true" />Destacar evento</Link>
        </article>
      ))}

      {tickets.map((item) => (
        <article key={`tickets-${item.eventId}`} className="flex flex-wrap items-center gap-4 rounded-[22px] border border-primary/20 bg-primary/[0.06] p-4 shadow-[var(--em-shadow-card)] sm:p-5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-brand"><Users className="size-5" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <p className="break-words font-semibold">{count(item.waitlisted)} {item.waitlisted === 1 ? "pessoa está" : "pessoas estão"} na lista de espera de {item.name}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">Tem procura. Se fizer sentido, abra a venda de ingressos por Pix nas configurações do evento.</p>
          </div>
          <Link href={`/eventos/${encodeURIComponent(item.eventId)}/editar#event-tickets-title`} className="em-btn em-btn-outline min-h-11"><Ticket className="size-4" aria-hidden="true" />Configurar ingressos</Link>
        </article>
      ))}

      {showChecklist && (
        <article aria-labelledby="organizer-checklist-title" className="rounded-[22px] border bg-card p-5 shadow-[var(--em-shadow-card)]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="organizer-checklist-title" className="font-semibold">Primeiros passos de organizador</h3>
            <p className="text-sm text-muted-foreground">{done} de {items.length} concluídos</p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progresso dos primeiros passos" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(done / items.length) * 100}%` }} />
          </div>
          <ol className="mt-4 grid gap-2 sm:grid-cols-2">
            {items.map((item, index) => (
              <li key={item.title} className={cn("flex items-center gap-3 rounded-2xl border px-3 py-2", item.done ? "bg-muted/40" : "bg-background")}>
                <span aria-hidden="true" className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold", item.done ? "bg-emerald-600 text-white dark:bg-emerald-500" : "border bg-card text-muted-foreground")}>{item.done ? <Check className="size-4" /> : index + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-medium", item.done && "text-muted-foreground line-through decoration-muted-foreground/50")}>{item.title}<span className="sr-only">{item.done ? " (concluído)" : " (pendente)"}</span></p>
                  {!item.done && <Link href={item.href} className={cn(linkClass, "text-sm")}>{item.action}<ArrowRight className="size-3.5" aria-hidden="true" /></Link>}
                </div>
              </li>
            ))}
          </ol>
        </article>
      )}
    </section>
  );
}
