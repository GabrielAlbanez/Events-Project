"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, BadgeDollarSign, CalendarHeart, Calculator, Info, MapPin, PartyPopper, Presentation, Receipt, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GROWTH_RANGES, type GrowthRange } from "@/lib/growth/marketing";
import type { GrowthFunnel } from "@/lib/services/growthFunnel";
import { cn } from "@/lib/utils";

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const num = (value: number) => new Intl.NumberFormat("pt-BR").format(value);
const shortDay = (day: string) => { const [, month, date] = day.split("-"); return `${date}/${month}`; };
const loadError = "Não foi possível carregar o funil. Confira suas permissões e tente novamente.";

/** Sales funnel: sales-page visits (with consent), organizers, events and revenue in the chosen range. */
export function GrowthPanel() {
  const [days, setDays] = useState<GrowthRange>(30);
  const [data, setData] = useState<GrowthFunnel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);

  const load = useCallback(async (range: GrowthRange) => {
    const id = ++request.current;
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/admin/growth?dias=${range}`, { credentials: "same-origin", cache: "no-store" });
      const body: unknown = await response.json().catch(() => null);
      if (id !== request.current) return;
      if (!response.ok) {
        setError(body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : loadError);
        return;
      }
      setData(body as GrowthFunnel);
    } catch {
      if (id === request.current) setError(loadError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(days); }, [days, load]);

  const funnel = data ? [
    { label: "Visitas à página para organizadores", value: data.visits.organizerPage },
    { label: "Cliques em \"Publicar meu evento grátis\"", value: data.visits.ctaClicks },
    { label: "Organizadores ativos", value: data.organizers.active, note: `${num(data.organizers.firstEvent)} ${data.organizers.firstEvent === 1 ? "novo" : "novos"} (primeiro evento)` },
    { label: "Eventos cadastrados", value: data.events.created },
    { label: "Pedidos de ingresso pagos", value: data.revenue.paidOrders },
  ] : [];
  const max = Math.max(1, ...funnel.map((step) => step.value));
  const noVisits = data ? data.visits.organizerPage + data.visits.ctaClicks + data.visits.calculator + data.visits.pitch === 0 : false;
  const dailyMax = data ? Math.max(1, ...data.daily.map((day) => day.organizerPage)) : 1;
  const clickRate = data && data.visits.organizerPage > 0 ? Math.round((data.visits.ctaClicks / data.visits.organizerPage) * 1000) / 10 : null;

  return (
    <section aria-labelledby="growth-title" aria-busy={loading} className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="growth-title" className="text-xl font-semibold">Funil de vendas</h2>
          <p className="mt-1 text-sm text-muted-foreground">{data ? `De ${shortDay(data.from)} a ${shortDay(data.to)} (UTC)` : "Visitas, organizadores, eventos e receita."}</p>
        </div>
        <div role="group" aria-label="Período" className="inline-flex rounded-full border bg-card p-1">
          {GROWTH_RANGES.map((range) => (
            <button key={range} type="button" aria-pressed={days === range} onClick={() => setDays(range)} className={cn("min-h-10 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none", days === range ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{range} dias</button>
          ))}
        </div>
      </div>

      {loading && !data ? (
        <div role="status" className="grid gap-3 sm:grid-cols-3"><span className="sr-only">Carregando funil...</span>{[0, 1, 2].map((index) => <div key={index} aria-hidden="true" className="h-28 animate-pulse rounded-[22px] border bg-card motion-reduce:animate-none" />)}</div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-center gap-4 rounded-[22px] border bg-card p-8 text-center shadow-[var(--em-shadow-card)]">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive"><AlertCircle className="size-6" aria-hidden="true" /></span>
          <p className="max-w-md text-sm leading-6">{error}</p>
          <Button type="button" className="min-h-11" onClick={() => void load(days)}>Tentar novamente</Button>
        </div>
      ) : data ? (
        <div className={cn("space-y-5 transition-opacity motion-reduce:transition-none", loading && "opacity-60")}>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: Receipt, label: "Vendido em ingressos", value: brl(data.revenue.grossCents), detail: `${num(data.revenue.ticketsSold)} ingressos em ${num(data.revenue.paidOrders)} pedidos` },
              { icon: BadgeDollarSign, label: "Taxa EventMap", value: brl(data.revenue.feeCents), detail: "Retida dos pedidos pagos" },
              { icon: Sparkles, label: "Destaques ativados", value: brl(data.revenue.promotionCents), detail: `${num(data.revenue.promotionsSold)} ${data.revenue.promotionsSold === 1 ? "destaque" : "destaques"}` },
            ].map((item) => (
              <div key={item.label} className="rounded-[22px] border bg-card p-5 shadow-[var(--em-shadow-card)]">
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><item.icon className="size-4 text-brand" aria-hidden="true" />{item.label}</p>
                <p className="mt-2 text-2xl font-bold tracking-tight">{item.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{item.detail}</p>
              </div>
            ))}
          </div>

          <div className="rounded-[22px] border bg-card p-5 shadow-[var(--em-shadow-card)] sm:p-6">
            <h3 className="font-semibold">Da visita à venda</h3>
            <ol className="mt-4 space-y-3">
              {funnel.map((step) => (
                <li key={step.label} className="grid gap-1.5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-center sm:gap-4">
                  <span className="text-sm">{step.label}{step.note && <span className="block text-xs text-muted-foreground">{step.note}</span>}</span>
                  <span className="flex items-center gap-3">
                    <span className="relative h-8 flex-1 overflow-hidden rounded-[10px] bg-primary/10" aria-hidden="true"><span className="absolute inset-y-0 left-0 rounded-[10px] bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${step.value > 0 ? Math.max(2, (step.value / max) * 100) : 0}%` }} /></span>
                    <span className="w-16 text-right font-mono text-sm font-semibold tabular-nums">{num(step.value)}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {clickRate !== null && <span className="rounded-full bg-muted px-3 py-1">Taxa de clique no CTA: <strong>{clickRate.toLocaleString("pt-BR")}%</strong></span>}
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1"><Calculator className="size-3.5" aria-hidden="true" />Calculadora usada: <strong>{num(data.visits.calculator)}</strong></span>
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1"><Presentation className="size-3.5" aria-hidden="true" />Apresentação vista: <strong>{num(data.visits.pitch)}</strong></span>
              {data.campaigns && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1"><PartyPopper className="size-3.5" aria-hidden="true" />Página do Réveillon: <strong>{num(data.campaigns.reveillonViews)}</strong> {data.campaigns.reveillonViews === 1 ? "visita" : "visitas"} · <strong>{num(data.campaigns.reveillonShares)}</strong> {data.campaigns.reveillonShares === 1 ? "compartilhamento" : "compartilhamentos"} · <strong>{num(data.campaigns.reveillonHomeClicks)}</strong> {data.campaigns.reveillonHomeClicks === 1 ? "clique na home" : "cliques na home"}</span>}
              {data.campaigns && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1"><Sparkles className="size-3.5" aria-hidden="true" />Página do fim de semana: <strong>{num(data.campaigns.weekendViews)}</strong> {data.campaigns.weekendViews === 1 ? "visita" : "visitas"} · <strong>{num(data.campaigns.weekendShares)}</strong> {data.campaigns.weekendShares === 1 ? "compartilhamento" : "compartilhamentos"}</span>}
              {data.campaigns && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1" title="Contagem por navegador e por intervalo, não por evento: indica tendência, não taxa exata."><MapPin className="size-3.5" aria-hidden="true" />Ficha do evento no mapa: <strong>{num(data.campaigns.drawerOpens)}</strong> {data.campaigns.drawerOpens === 1 ? "abertura" : "aberturas"} · <strong>{num(data.campaigns.drawerBuyClicks)}</strong> {data.campaigns.drawerBuyClicks === 1 ? "clique em comprar" : "cliques em comprar"} · <strong>{num(data.campaigns.drawerPageClicks)}</strong> {data.campaigns.drawerPageClicks === 1 ? "clique na página completa" : "cliques na página completa"} · <strong>{num(data.campaigns.drawerRouteClicks)}</strong> {data.campaigns.drawerRouteClicks === 1 ? "clique em traçar rota" : "cliques em traçar rota"}</span>}
              {data.campaigns && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1" title="Contagem por navegador e por intervalo, não por evento: indica tendência, não taxa exata."><MapPin className="size-3.5" aria-hidden="true" />Mapa da semana na home: <strong>{num(data.campaigns.homeMapViews)}</strong> {data.campaigns.homeMapViews === 1 ? "vista" : "vistas"} · <strong>{num(data.campaigns.homeMapOpens)}</strong> {data.campaigns.homeMapOpens === 1 ? "abertura" : "aberturas"} · <strong>{num(data.campaigns.homeMapPinClicks)}</strong> {data.campaigns.homeMapPinClicks === 1 ? "clique em pino" : "cliques em pino"} · <strong>{num(data.campaigns.homeMapEventClicks)}</strong> {data.campaigns.homeMapEventClicks === 1 ? "clique em ver evento" : "cliques em ver evento"} · <strong>{num(data.campaigns.homeMapRouteClicks)}</strong> {data.campaigns.homeMapRouteClicks === 1 ? "clique em como chegar" : "cliques em como chegar"} · <strong>{num(data.campaigns.homeMapCopyClicks)}</strong> {data.campaigns.homeMapCopyClicks === 1 ? "cópia de endereço" : "cópias de endereço"} · <strong>{num(data.campaigns.homeMapFullClicks)}</strong> {data.campaigns.homeMapFullClicks === 1 ? "clique no mapa completo" : "cliques no mapa completo"}</span>}
              {data.digest && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1" title="Contagem atual de inscritos e de pessoas que receberam o resumo nos últimos 7 dias, independente do período escolhido."><CalendarHeart className="size-3.5" aria-hidden="true" />Resumo do fim de semana: <strong>{num(data.digest.subscribers)}</strong> {data.digest.subscribers === 1 ? "inscrito" : "inscritos"} · <strong>{num(data.digest.sentThisWeek)}</strong> {data.digest.sentThisWeek === 1 ? "pessoa recebeu" : "pessoas receberam"} nos últimos 7 dias</span>}
            </div>
          </div>

          <div className="rounded-[22px] border bg-card p-5 shadow-[var(--em-shadow-card)] sm:p-6">
            <h3 className="font-semibold">Visitas por dia à página para organizadores</h3>
            {noVisits ? (
              <div className="mt-4 flex gap-3 rounded-2xl border border-dashed p-4 text-sm leading-6 text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                <p>Nenhuma visita medida neste período. As métricas das páginas de venda só contam visitantes que aceitaram as métricas opcionais, conforme a LGPD, e cada navegador conta no máximo uma visita por hora.</p>
              </div>
            ) : (
              <>
                <div className="mt-4 flex h-32 items-end gap-[2px]" aria-hidden="true">
                  {data.daily.map((day) => (
                    <span key={day.day} title={`${shortDay(day.day)}: ${num(day.organizerPage)} visitas, ${num(day.ctaClicks)} cliques`} className="relative flex-1 rounded-t-[4px] bg-primary/15" style={{ height: "100%" }}>
                      <span className="absolute inset-x-0 bottom-0 rounded-t-[4px] bg-primary" style={{ height: `${(day.organizerPage / dailyMax) * 100}%` }} />
                    </span>
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-xs text-muted-foreground" aria-hidden="true"><span>{shortDay(data.daily[0]?.day ?? data.from)}</span><span>{shortDay(data.daily[data.daily.length - 1]?.day ?? data.to)}</span></div>
                <table className="sr-only">
                  <caption>Visitas e cliques por dia</caption>
                  <thead><tr><th scope="col">Dia</th><th scope="col">Visitas</th><th scope="col">Cliques no CTA</th></tr></thead>
                  <tbody>{data.daily.map((day) => <tr key={day.day}><th scope="row">{shortDay(day.day)}</th><td>{day.organizerPage}</td><td>{day.ctaClicks}</td></tr>)}</tbody>
                </table>
              </>
            )}
            <p className="mt-3 text-xs text-muted-foreground">Visitas e cliques contam só quem aceitou as métricas opcionais; o total real de visitantes é maior. Organizadores, eventos e receita vêm do banco e são completos.</p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
