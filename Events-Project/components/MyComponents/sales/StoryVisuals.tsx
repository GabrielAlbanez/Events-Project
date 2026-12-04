"use client";

import { BarChart3, CalendarDays, Check, CheckCircle2, ImageIcon, MapPin, QrCode, Users } from "lucide-react";
import { DemoQr } from "@/components/MyComponents/landing/DemoQr";
import { TICKET_FEE_PERCENT, ticketOrderTotals } from "@/lib/tickets";
import { cn } from "@/lib/utils";
import { formatBRL, type SalesStepId } from "./salesData";
import styles from "./Sales.module.css";

/*
 * Small product mockups for each step of the story. They are examples, labeled as such,
 * built from the app's tokens (no screenshots, no real people). Animations replay when `active` turns on.
 */

const card = "rounded-[22px] border bg-card p-4 shadow-[var(--em-shadow-elevated)] sm:p-5";
const label = "text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground";
const EXAMPLE_PRICE_CENTS = 4500;

function ExampleTag() {
  return <span className="inline-flex items-center rounded-full border border-dashed border-muted-foreground/40 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">exemplo</span>;
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={card}>
      <div className="mb-4 flex items-center justify-between gap-3"><p className="text-sm font-semibold">{title}</p><ExampleTag /></div>
      {children}
    </div>
  );
}

function Publish({ on }: { on: boolean }) {
  return (
    <Frame title="Novo evento">
      <div className="space-y-2.5">
        {[{ k: "Nome", v: "Show no parque" }, { k: "Quando", v: "Sábado, 20h" }, { k: "Onde", v: "Parque da cidade" }].map((field, index) => (
          <div key={field.k} className="rounded-2xl border bg-background px-3.5 py-2.5">
            <p className={label}>{field.k}</p>
            <p className={cn("mt-0.5 text-sm font-medium", on && styles.rise)} style={{ animationDelay: `${0.15 + index * 0.18}s` }}>{field.v}</p>
          </div>
        ))}
        <div className="flex items-center gap-2 rounded-2xl border border-dashed bg-muted/40 px-3.5 py-3 text-sm text-muted-foreground"><ImageIcon className="size-4" aria-hidden="true" />Capa do evento</div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300", on && styles.pop)} style={{ animationDelay: "0.9s" }}><CheckCircle2 className="size-3.5" aria-hidden="true" />Triagem aprovada</span>
        <span className="em-btn em-btn-primary pointer-events-none min-h-10 px-4 text-sm">Publicar</span>
      </div>
    </Frame>
  );
}

function OnMap({ on }: { on: boolean }) {
  return (
    <Frame title="Mapa da cidade">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border bg-[hsl(var(--primary)/0.06)]">
        <svg viewBox="0 0 320 240" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <g stroke="hsl(var(--border))" strokeWidth="8" fill="none" strokeLinecap="round"><path d="M-10 70 L330 52" /><path d="M-10 170 L330 196" /><path d="M96 -10 L120 250" /><path d="M236 -10 L214 250" /></g>
          <path d="M-10 118 C80 96 140 150 210 124 S300 100 330 112" stroke="hsl(var(--primary)/0.18)" strokeWidth="14" fill="none" />
          {[{ x: 60, y: 120 }, { x: 270, y: 70 }, { x: 180, y: 210 }].map((pin, index) => <circle key={index} cx={pin.x} cy={pin.y} r="7" fill="hsl(var(--primary)/0.45)" />)}
        </svg>
        <div className={cn("absolute left-[46%] top-[34%] -translate-x-1/2", on && styles.pop)} style={{ animationDelay: "0.2s" }}>
          <MapPin className="size-10 fill-primary text-primary drop-shadow-lg" aria-hidden="true" />
        </div>
        <div className={cn("absolute bottom-3 left-3 right-3 rounded-2xl border bg-card p-3 shadow-[var(--em-shadow-card)]", on && styles.rise)} style={{ animationDelay: "0.55s" }}>
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl bg-primary/10 text-brand"><span className="text-sm font-bold leading-none">14</span><span className="text-[9px] font-semibold uppercase">dez</span></span>
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">Show no parque</span><span className="block truncate text-xs text-muted-foreground">Parque da cidade · a 1,2 km</span></span>
          </div>
        </div>
      </div>
    </Frame>
  );
}

function Registrations({ on }: { on: boolean }) {
  const people = ["Ana", "Bruno", "Carla", "Diego"];
  return (
    <Frame title="Inscrições">
      <ul className="space-y-2">
        {people.map((name, index) => (
          <li key={name} className={cn("flex items-center justify-between gap-3 rounded-2xl border bg-background px-3 py-2", on && styles.rise)} style={{ animationDelay: `${0.1 + index * 0.16}s` }}>
            <span className="flex items-center gap-2.5"><span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-brand" aria-hidden="true">{name[0]}</span><span className="text-sm font-medium">{name}</span></span>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{index < 3 ? "Confirmada" : "Lista de espera"}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <div className="flex items-center justify-between text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><Users className="size-3.5" aria-hidden="true" />Lotação</span><span className="font-semibold text-foreground">Lotado</span></div>
        <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full w-full rounded-full bg-primary", on && styles.grow)} style={{ animationDelay: "0.4s" }} /></div>
        <p className="mt-2 text-xs text-muted-foreground">Abriu vaga? A primeira pessoa da lista de espera é promovida automaticamente.</p>
      </div>
    </Frame>
  );
}

function PixSale({ on }: { on: boolean }) {
  const totals = ticketOrderTotals(EXAMPLE_PRICE_CENTS, 1);
  return (
    <Frame title="Venda por Pix">
      <div className={cn("flex items-center gap-3 rounded-2xl bg-[hsl(var(--cta)/0.18)] p-3.5", on && styles.rise)} style={{ animationDelay: "0.1s" }}>
        <span className="grid size-10 place-items-center rounded-xl bg-cta font-mono text-[11px] font-bold text-cta-foreground">PIX</span>
        <span><span className="block text-xs font-semibold text-muted-foreground">Pix confirmado · ingresso pista</span><span className="block text-lg font-bold">{formatBRL(totals.grossCents)}</span></span>
      </div>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Vai para a sua conta do Mercado Pago</dt><dd className="font-semibold text-brand">{formatBRL(totals.netCents)}</dd></div>
        <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Taxa EventMap ({TICKET_FEE_PERCENT}%)</dt><dd className="font-semibold">{formatBRL(totals.feeCents)}</dd></div>
      </dl>
      <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span className={cn("h-full bg-primary", on && styles.grow)} style={{ width: `${100 - TICKET_FEE_PERCENT}%`, animationDelay: "0.35s" }} />
        <span className="h-full flex-1 bg-cta" />
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Fora a tarifa do Pix do Mercado Pago.</p>
    </Frame>
  );
}

function Door({ on }: { on: boolean }) {
  return (
    <Frame title="Check-in na entrada">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="relative mx-auto w-full max-w-[150px] overflow-hidden rounded-2xl border bg-white p-2.5">
          <DemoQr seed={1412} className="block h-auto w-full" />
          <span aria-hidden="true" className={cn("absolute inset-x-2 top-2 h-0.5 rounded-full bg-cta shadow-[0_0_12px_hsl(var(--cta))]", on && styles.scan)} style={{ ["--scan-distance" as string]: "120px" }} />
        </div>
        <div className="space-y-2">
          <span className={cn("flex size-12 items-center justify-center rounded-full bg-emerald-500 text-white", on && styles.pop)} style={{ animationDelay: "0.6s" }}><Check className="size-6" aria-hidden="true" /></span>
          <p className="text-sm font-semibold">Entrada liberada</p>
          <p className="text-xs text-muted-foreground">Ingresso 1 de 1</p>
        </div>
      </div>
      <p className="mt-4 flex items-center gap-2 rounded-2xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground"><QrCode className="size-4 shrink-0 text-brand" aria-hidden="true" />Você e sua equipe usam o celular. Sem lista impressa.</p>
    </Frame>
  );
}

function Report({ on }: { on: boolean }) {
  const bars = [{ k: "Visualizações", w: 100 }, { k: "Inscrições", w: 58 }, { k: "Check-ins", w: 44 }];
  return (
    <Frame title="Resultados do evento">
      <ul className="space-y-3">
        {bars.map((bar, index) => (
          <li key={bar.k}>
            <p className="text-xs font-medium text-muted-foreground">{bar.k}</p>
            <div className="mt-1 h-7 overflow-hidden rounded-[10px] bg-muted"><div className={cn("h-full rounded-[10px] bg-primary", index === 2 && "bg-cta", on && styles.grow)} style={{ width: `${bar.w}%`, animationDelay: `${0.1 + index * 0.15}s` }} /></div>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><BarChart3 className="size-4 text-brand" aria-hidden="true" />Proporções ilustrativas. No painel real, os números do seu evento.</p>
      <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground"><CalendarDays className="size-4 text-brand" aria-hidden="true" />Duplique o evento para a próxima edição em um clique.</p>
    </Frame>
  );
}

const VISUALS: Record<SalesStepId, (props: { on: boolean }) => React.ReactElement> = {
  publica: Publish, mapa: OnMap, inscricoes: Registrations, pix: PixSale, portaria: Door, relatorio: Report,
};

export function StoryVisual({ id, active }: { id: SalesStepId; active: boolean }) {
  const Visual = VISUALS[id];
  // The key replays the entrance each time the step becomes active.
  return <Visual key={active ? `${id}-on` : `${id}-off`} on={active} />;
}
