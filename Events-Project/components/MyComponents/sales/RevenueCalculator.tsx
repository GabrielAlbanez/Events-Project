"use client";

import { useId, useRef, useState } from "react";
import { Calculator, Sparkles } from "lucide-react";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import { TICKET_FEE_PERCENT, TICKET_MIN_CENTS } from "@/lib/tickets";
import { PAYBACK_PACKAGE, calculateRevenue, formatBRL, formatCount } from "./salesData";
import styles from "./Sales.module.css";

const PRICE_MIN = Math.max(5, TICKET_MIN_CENTS / 100);
const PRICE_MAX = 300;
const QTY_MIN = 10;
const QTY_MAX = 3000;

/** How much the organizer receives: same fee helper as the checkout, Mercado Pago's own fee left out and said so. */
export function RevenueCalculator() {
  const ids = useId();
  const [price, setPrice] = useState(40);
  const [quantity, setQuantity] = useState(300);
  const used = useRef(false);
  const result = calculateRevenue(price * 100, quantity);
  const netShare = result.grossCents > 0 ? (result.netCents / result.grossCents) * 100 : 100 - TICKET_FEE_PERCENT;

  const touch = () => {
    if (used.current) return;
    used.current = true;
    trackMarketing("calculator_used");
  };

  const field = (id: string, text: string, value: number, display: string, min: number, max: number, step: number, onChange: (value: number) => void) => (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold">{text}</label>
        <output htmlFor={id} className="font-mono text-base font-bold tabular-nums text-brand">{display}</output>
      </div>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={display}
        onChange={(event) => { touch(); onChange(Number(event.target.value)); }}
        className="h-11 w-full cursor-pointer accent-[hsl(var(--primary))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      />
      <div className="flex justify-between text-xs text-muted-foreground" aria-hidden="true"><span>{min === PRICE_MIN ? formatBRL(min * 100) : formatCount(min)}</span><span>{max === PRICE_MAX ? formatBRL(max * 100) : formatCount(max)}</span></div>
    </div>
  );

  return (
    <section id="calculadora" aria-labelledby="sales-calc-title" className="scroll-mt-24 grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center">
      <div className="max-w-xl">
        <p className="em-eyebrow">Calculadora</p>
        <h2 id="sales-calc-title" className="em-title mt-3">Quanto entra na sua conta</h2>
        <p className="em-subtitle mt-4">A taxa do EventMap é de {TICKET_FEE_PERCENT}% por ingresso vendido e sai do valor do ingresso: quem compra paga exatamente o preço que você anunciou. Hoje, sem mensalidade e sem custo para publicar.</p>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">Simulação com os valores que você escolher, usando a mesma regra de taxa do checkout. Não é previsão de vendas.</p>
      </div>

      <div className="rounded-[22px] border bg-card p-5 shadow-[var(--em-shadow-elevated)] sm:p-7">
        <p className="mb-5 flex items-center gap-2 text-sm font-semibold"><Calculator className="size-4 text-brand" aria-hidden="true" />Simule seu evento</p>
        <div className="space-y-5">
          {field(`${ids}-price`, "Preço do ingresso", price, formatBRL(price * 100), PRICE_MIN, PRICE_MAX, 5, setPrice)}
          {field(`${ids}-qty`, "Ingressos vendidos", quantity, formatCount(quantity), QTY_MIN, QTY_MAX, 10, setQuantity)}
        </div>

        <div className="mt-6 flex h-4 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <span className={`${styles.barPart} h-full bg-primary`} style={{ width: `${netShare}%` }} />
          <span className={`${styles.barPart} h-full flex-1 bg-cta`} />
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3" aria-live="polite">
          <div><dt className="text-xs text-muted-foreground">Vendido</dt><dd className="mt-0.5 font-mono text-lg font-bold tabular-nums">{formatBRL(result.grossCents)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Você recebe</dt><dd className="mt-0.5 font-mono text-lg font-bold tabular-nums text-brand">{formatBRL(result.netCents)}</dd></div>
          <div className="col-span-2 sm:col-span-1"><dt className="text-xs text-muted-foreground">Taxa EventMap ({TICKET_FEE_PERCENT}%)</dt><dd className="mt-0.5 font-mono text-lg font-bold tabular-nums">{formatBRL(result.feeCents)}</dd></div>
        </dl>

        {result.paybackTickets !== null && (
          <p className="mt-5 flex items-start gap-2.5 rounded-2xl bg-[hsl(var(--primary)/0.08)] p-3.5 text-sm leading-6">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
            <span>O destaque de {PAYBACK_PACKAGE.label} ({formatBRL(PAYBACK_PACKAGE.amountCents)}) se paga com <strong>{formatCount(result.paybackTickets)} {result.paybackTickets === 1 ? "ingresso vendido" : "ingressos vendidos"}</strong> a esse preço.</span>
          </p>
        )}
        <p className="mt-4 text-xs leading-5 text-muted-foreground">Fora a tarifa do Pix do Mercado Pago, descontada pelo próprio Mercado Pago. Cálculo com um ingresso por pedido; em pedidos com vários ingressos, o arredondamento da taxa é feito uma vez por pedido.</p>
      </div>
    </section>
  );
}
