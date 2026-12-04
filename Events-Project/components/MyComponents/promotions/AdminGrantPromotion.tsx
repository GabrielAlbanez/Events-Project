"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, CalendarDays, CheckCircle2, ChevronRight, Clock3, Inbox, Loader2, Search, Sparkles, UserRound } from "lucide-react";
import { getPromotableEvent, grantPromotion, searchPromotableEvents } from "@/app/(actions)/promotions/action";
import type { PromotableEventItem } from "@/lib/services/promotions";
import { ADMIN_PROMOTION_MAX_DAYS, formatPromotionDate } from "@/lib/promotions";
import { useSocket } from "@/context/SocketContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const PRESET_DAYS = [3, 7, 15, 30] as const;
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_LIMIT = 20;
const searchError = "Não foi possível buscar os eventos. Confira sua conexão e permissões e tente novamente.";
const grantError = "Não foi possível destacar o evento. Tente novamente.";
const preselectError = "Não foi possível carregar o evento escolhido.";

type DurationChoice = number | "custom";
type GrantOutcome = { eventName: string; message: string; notified: boolean };
type AdminGrantPromotionProps = { initialEventId?: string };

const dayLabel = (days: number) => `${days} ${days === 1 ? "dia" : "dias"}`;
const notifiedLine = (notified: boolean) => notified ? "O organizador recebeu uma notificação." : "Evento sem organizador: ninguém foi notificado.";

/** Event dates are stored as YYYY-MM-DD; show them as DD/MM/YYYY without timezone shifts. */
function formatEventDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function featuredLabel(item: PromotableEventItem): string | null {
  if (!item.featuredUntil) return null;
  return item.featuredNow ? `Em destaque até ${formatPromotionDate(item.featuredUntil)}` : `Agendado até ${formatPromotionDate(item.featuredUntil)}`;
}

function organizerLabel(item: PromotableEventItem): string {
  if (!item.organizer) return "Sem organizador";
  return item.organizer.name || "Organizador sem nome";
}

function parseCustomDays(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const days = Number(trimmed);
  return days >= 1 && days <= ADMIN_PROMOTION_MAX_DAYS ? days : null;
}

function FeaturedChip({ item }: { item: PromotableEventItem }) {
  const label = featuredLabel(item);
  if (!label) return null;
  return (
    <span className={"inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold " + (item.featuredNow ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200" : "bg-primary/10 text-brand")}>
      {item.featuredNow ? <CheckCircle2 className="size-3.5" aria-hidden="true" /> : <Clock3 className="size-3.5" aria-hidden="true" />}
      {label}
    </span>
  );
}

function EventMeta({ item }: { item: PromotableEventItem }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4 shrink-0" aria-hidden="true" />{formatEventDate(item.dataInicio)}</span>
      <span className="inline-flex min-w-0 items-center gap-1.5"><UserRound className="size-4 shrink-0" aria-hidden="true" /><span className="break-words">{organizerLabel(item)}</span></span>
    </span>
  );
}

export default function AdminGrantPromotion({ initialEventId }: AdminGrantPromotionProps) {
  const socket = useSocket();
  const [query, setQuery] = useState("");
  const [shownQuery, setShownQuery] = useState("");
  const [results, setResults] = useState<PromotableEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<PromotableEventItem | null>(null);
  const [choice, setChoice] = useState<DurationChoice>(7);
  const [customDays, setCustomDays] = useState("");
  const [granting, setGranting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [outcome, setOutcome] = useState<GrantOutcome | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // Shortcut from the event page: the event is loaded by id and the search stays hidden meanwhile.
  const [preselecting, setPreselecting] = useState(Boolean(initialEventId));
  const [preselectMessage, setPreselectMessage] = useState("");
  const preselectingRef = useRef(Boolean(initialEventId));
  const request = useRef(0);
  const searchInput = useRef<HTMLInputElement>(null);
  const durationTitle = useRef<HTMLHeadingElement>(null);
  const doneTitle = useRef<HTMLHeadingElement>(null);
  const focusSearchNext = useRef(false);

  const search = useCallback(async (value: string, announce = true) => {
    const id = ++request.current;
    setLoading(true); setError("");
    try {
      const result = await searchPromotableEvents(value);
      if (id !== request.current) return;
      if (!result.success) { setError(result.message === "Acesso negado." ? searchError : result.message); return; }
      setResults(result.data); setShownQuery(value);
      if (announce) setAnnouncement(result.data.length ? `${result.data.length} ${result.data.length === 1 ? "evento encontrado" : "eventos encontrados"}.` : "Nenhum evento encontrado.");
    } catch {
      if (id === request.current) setError(searchError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  // Debounced search; an empty query lists the next published events right away.
  useEffect(() => {
    const value = query.trim();
    // While the preselected event loads, the list fills in silently for "Trocar evento".
    const timer = window.setTimeout(() => { void search(value, !preselectingRef.current); }, value ? SEARCH_DEBOUNCE_MS : 0);
    return () => window.clearTimeout(timer);
  }, [query, search]);

  useEffect(() => {
    if (!initialEventId) return;
    let cancelled = false;
    const finish = () => { preselectingRef.current = false; setPreselecting(false); };
    getPromotableEvent(initialEventId)
      .then((result) => {
        if (cancelled) return;
        if (result.success) { setSelected(result.data); setChoice(7); setCustomDays(""); setActionError(""); setOutcome(null); }
        else setPreselectMessage(result.message);
      })
      .catch(() => { if (!cancelled) setPreselectMessage(preselectError); })
      .finally(() => { if (!cancelled) finish(); });
    return () => { cancelled = true; };
  }, [initialEventId]);

  const selectedId = selected?.id ?? null;
  useEffect(() => {
    if (selectedId) { durationTitle.current?.focus(); return; }
    if (focusSearchNext.current) { focusSearchNext.current = false; searchInput.current?.focus(); }
  }, [selectedId]);

  // The submit button unmounts on success, so keep keyboard focus on the confirmation.
  useEffect(() => { if (outcome) doneTitle.current?.focus(); }, [outcome]);

  const days = choice === "custom" ? parseCustomDays(customDays) : choice;
  const customInvalid = choice === "custom" && customDays.trim() !== "" && days === null;

  const pick = (item: PromotableEventItem) => {
    setSelected(item); setChoice(7); setCustomDays(""); setActionError(""); setOutcome(null); setPreselectMessage("");
  };

  const backToSearch = () => {
    if (granting) return;
    focusSearchNext.current = true;
    setSelected(null); setActionError(""); setOutcome(null);
  };

  const confirm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || granting) return;
    if (!days) { setActionError(`Informe um número inteiro de 1 a ${ADMIN_PROMOTION_MAX_DAYS} dias.`); return; }
    setGranting(true); setActionError("");
    try {
      const result = await grantPromotion({ eventId: selected.id, days });
      if (!result.success) { setActionError(result.message); return; }
      setOutcome({ eventName: selected.nome, message: result.message, notified: result.data.notified });
      setAnnouncement(`${result.message} ${notifiedLine(result.data.notified)}`);
      // Catalog, home and map refresh in real time when a highlight starts.
      socket.emit("create-event");
      void search(query.trim(), false);
    } catch {
      setActionError(grantError);
    } finally {
      setGranting(false);
    }
  };

  const featuredNote = selected?.featuredUntil
    ? `${selected.featuredNow ? `Este evento já está em destaque até ${formatPromotionDate(selected.featuredUntil)}.` : `Este evento já tem destaque agendado até ${formatPromotionDate(selected.featuredUntil)}.`} O novo período começa quando o atual terminar.`
    : null;

  return (
    <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="min-w-0">
          <Link href="/admin/destaques" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">← Destaques</Link>
          <p className="mt-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-brand"><Sparkles className="size-4" aria-hidden="true" />Cortesia</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Destacar evento</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Dê destaque gratuito a qualquer evento publicado que ainda não terminou. O organizador recebe uma notificação, e a cortesia não entra na receita.</p>
        </header>

        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">{announcement}</p>

        {preselecting ? (
          <section role="status" aria-busy="true" aria-labelledby="grant-preselect-title" className="rounded-[22px] border bg-card p-5 sm:p-6 shadow-[var(--em-shadow-card)]">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Evento escolhido</p>
            <h2 id="grant-preselect-title" className="mt-2 flex items-center gap-2 text-lg font-semibold"><Loader2 className="size-5 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" />Carregando o evento...</h2>
            <div aria-hidden="true" className="mt-4 space-y-2"><div className="h-4 w-2/3 animate-pulse rounded-full bg-muted motion-reduce:animate-none" /><div className="h-4 w-1/3 animate-pulse rounded-full bg-muted motion-reduce:animate-none" /></div>
          </section>
        ) : !selected ? (
          <section aria-labelledby="grant-search-title" className="space-y-4">
            <h2 id="grant-search-title" className="sr-only">Escolha o evento</h2>
            {preselectMessage && (
              <div role="alert" className="flex items-start gap-3 rounded-[22px] border border-destructive/25 bg-destructive/10 p-4 text-sm">
                <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-700 dark:text-red-300" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="break-words font-semibold text-red-700 dark:text-red-300">{preselectMessage}</p>
                  <p className="mt-1 text-muted-foreground">Busque outro evento pelo nome abaixo.</p>
                </div>
              </div>
            )}
            <form role="search" className="rounded-[22px] border bg-card p-4 sm:p-5 shadow-[var(--em-shadow-card)]" onSubmit={(event) => { event.preventDefault(); void search(query.trim()); }}>
              <label htmlFor="grant-search" className="block text-sm font-medium">Buscar evento pelo nome</label>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input ref={searchInput} id="grant-search" type="search" value={query} maxLength={80} autoComplete="off" placeholder="Ex.: Festival de Inverno" className="pl-11 pr-11" aria-describedby="grant-search-hint" onChange={(event) => setQuery(event.target.value)} />
                {loading && <Loader2 className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />}
              </div>
              <p id="grant-search-hint" className="mt-2 text-xs text-muted-foreground">Só aparecem eventos publicados que ainda não terminaram.</p>
            </form>

            {loading && results.length === 0 && !error ? (
              <div role="status" aria-busy="true" className="space-y-3"><span className="sr-only">Buscando eventos...</span>{[0, 1, 2].map((index) => <div key={index} aria-hidden="true" className="h-24 animate-pulse rounded-[22px] border bg-card motion-reduce:animate-none shadow-[var(--em-shadow-card)]" />)}</div>
            ) : error ? (
              <div role="alert" className="flex flex-col items-center gap-4 rounded-[22px] border bg-card p-8 text-center shadow-[var(--em-shadow-card)]">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive"><AlertCircle className="size-6" aria-hidden="true" /></span>
                <p className="max-w-md text-sm leading-6">{error}</p>
                <Button type="button" className="min-h-11" onClick={() => void search(query.trim())}>Tentar novamente</Button>
              </div>
            ) : results.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-[22px] border border-dashed bg-card p-8 text-center">
                <Inbox className="size-8 text-brand" aria-hidden="true" />
                {shownQuery ? (
                  <><p className="break-words font-medium">Nenhum evento encontrado para &ldquo;{shownQuery}&rdquo;</p><p className="text-sm text-muted-foreground">Confira o nome ou busque por outra palavra.</p></>
                ) : (
                  <><p className="font-medium">Nenhum evento publicado por vir</p><p className="text-sm text-muted-foreground">Quando houver eventos publicados que ainda não terminaram, eles aparecem aqui.</p></>
                )}
              </div>
            ) : (
              <div aria-busy={loading} className={"space-y-3 transition-opacity motion-reduce:transition-none " + (loading ? "opacity-60" : "")}>
                <h3 className="break-words text-lg font-semibold">{shownQuery ? <>Resultados para &ldquo;{shownQuery}&rdquo;</> : "Próximos eventos"} <span className="font-normal text-muted-foreground">· {results.length}</span></h3>
                <ul className="space-y-3">
                  {results.map((item) => (
                    <li key={item.id}>
                      <button type="button" onClick={() => pick(item)} className="group flex min-h-11 w-full items-center gap-3 rounded-[22px] border bg-card p-4 text-left shadow-[var(--em-shadow-card)] transition-colors motion-reduce:transition-none hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:p-5">
                        <span className="min-w-0 flex-1">
                          <span className="block break-words font-semibold">{item.nome}</span>
                          <EventMeta item={item} />
                          {item.featuredUntil && <span className="mt-2 block"><FeaturedChip item={item} /></span>}
                        </span>
                        <span className="sr-only">Escolher este evento</span>
                        <ChevronRight className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-brand" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
                {results.length >= SEARCH_LIMIT && <p className="text-xs text-muted-foreground">Mostrando os {SEARCH_LIMIT} primeiros. Refine a busca para encontrar outros eventos.</p>}
              </div>
            )}
          </section>
        ) : outcome ? (
          <section aria-labelledby="grant-done-title" className="rounded-[22px] border bg-card p-5 sm:p-6 shadow-[var(--em-shadow-card)]">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-200"><CheckCircle2 className="size-5" aria-hidden="true" /></span>
              <div className="min-w-0">
                <h2 id="grant-done-title" ref={doneTitle} tabIndex={-1} className="rounded-md text-xl font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Destaque concedido</h2>
                <p className="mt-1 break-words text-sm leading-6">{outcome.message}</p>
                <p className="mt-1 text-sm text-muted-foreground">{notifiedLine(outcome.notified)}</p>
              </div>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button asChild variant="outline" className="min-h-11"><Link href="/admin/destaques">Ver destaques</Link></Button>
              <Button type="button" variant="cta" className="min-h-11" onClick={backToSearch}>Destacar outro evento</Button>
            </div>
          </section>
        ) : (
          <section aria-labelledby="grant-duration-title" className="rounded-[22px] border bg-card p-5 sm:p-6 shadow-[var(--em-shadow-card)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Evento escolhido</p>
                <p className="mt-1 break-words text-lg font-semibold">{selected.nome}</p>
                <EventMeta item={selected} />
                {selected.featuredUntil && <span className="mt-2 block"><FeaturedChip item={selected} /></span>}
              </div>
              <Button type="button" variant="outline" className="min-h-11" disabled={granting} onClick={backToSearch}>Trocar evento</Button>
            </div>

            <form className="mt-6 border-t pt-5" onSubmit={(event) => void confirm(event)}>
              <h2 id="grant-duration-title" ref={durationTitle} tabIndex={-1} className="rounded-md text-xl font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Por quanto tempo?</h2>
              <p className="mt-1 text-sm text-muted-foreground">Sem cobrança. O destaque começa agora{selected.featuredUntil ? " ou logo após o período atual" : ""}.</p>
              <fieldset className="mt-4" disabled={granting}>
                <legend className="sr-only">Duração do destaque</legend>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {PRESET_DAYS.map((preset) => (
                    <label key={preset} className={"relative flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border px-3 py-3 text-sm font-semibold transition-colors motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 " + (choice === preset ? "border-primary bg-primary/5" : "bg-background hover:border-primary/40")}>
                      <input type="radio" name="grant-duration" value={preset} checked={choice === preset} onChange={() => { setChoice(preset); setActionError(""); }} className="sr-only" />
                      {choice === preset && <CheckCircle2 className="size-4 text-brand" aria-hidden="true" />}
                      {dayLabel(preset)}
                    </label>
                  ))}
                </div>
                <div className={"mt-3 flex flex-wrap items-center gap-3 rounded-2xl border p-3 transition-colors motion-reduce:transition-none " + (choice === "custom" ? "border-primary bg-primary/5" : "bg-background")}>
                  <label htmlFor="grant-custom-days" className="text-sm font-medium">Outro período</label>
                  <div className="flex items-center gap-2">
                    <Input id="grant-custom-days" type="number" inputMode="numeric" min={1} max={ADMIN_PROMOTION_MAX_DAYS} step={1} value={customDays} placeholder="1 a 30" className="w-28" aria-invalid={customInvalid} aria-describedby="grant-custom-hint"
                      onFocus={() => setChoice("custom")} onChange={(event) => { setChoice("custom"); setCustomDays(event.target.value); setActionError(""); }} />
                    <span className="text-sm text-muted-foreground">dias</span>
                  </div>
                  <p id="grant-custom-hint" className={"basis-full text-xs " + (customInvalid ? "text-red-700 dark:text-red-300" : "text-muted-foreground")}>{customInvalid ? `Use um número inteiro de 1 a ${ADMIN_PROMOTION_MAX_DAYS}.` : `De 1 a ${ADMIN_PROMOTION_MAX_DAYS} dias.`}</p>
                </div>
              </fieldset>

              {featuredNote && <p className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm leading-6">{featuredNote}</p>}
              <p className="mt-4 text-sm text-muted-foreground">{selected.organizer ? "O organizador vai receber uma notificação." : "Evento sem organizador: ninguém será notificado."}</p>
              {actionError && <p role="alert" className="mt-4 break-words rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-sm text-red-700 dark:text-red-300">{actionError}</p>}

              <div className="mt-5 flex justify-end">
                <Button type="submit" variant="cta" className="min-h-11 w-full sm:w-auto" disabled={granting || !days}>
                  {granting ? <><Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Destacando...</> : days ? `Destacar por ${dayLabel(days)}` : "Escolha a duração"}
                </Button>
              </div>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
