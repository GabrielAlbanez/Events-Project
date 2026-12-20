"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Drawer, DrawerContent, DrawerHeader, DrawerBody, DrawerFooter, Button } from "@heroui/react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useReducedMotion } from "framer-motion";
import { CalendarDays, Check, Copy, MapPin, Navigation, X } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { parseEventDate } from "@/lib/discoveryPeriod";
import { googleCalendarLink } from "@/lib/googleCalendarLink";
import { eventCity } from "@/lib/eventCity";
import { drawerCase, drawerPriceLabel, eventIsPast, type DrawerAction, type DrawerCaseInput, type DrawerLineTone, type DrawerRegistration } from "@/lib/eventDrawerCase";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import { hasMetricConsent } from "@/lib/metricConsent";
import { getTicketPurchaseState } from "@/app/(actions)/tickets/action";
import { FadeInView } from "@/components/animations/FadeInView";
import { animationConfig } from "@/components/animations/config";
import { EventStatusBadge } from "@/components/ui/status-badge";
import type { Evento } from "@/types";
import EventPublicActions, { trackEngagement, type RegistrationSnapshot, type RegistrationState } from "./EventPublicActions";
import { EventDateBlock } from "./EventDateBlock";
import { EventArtwork } from "./EventArtwork";

/** Full event from the map plus resolved coordinates; `intialDate`/`finishDate` kept for backward compatibility. */
type DrawerEvento = Evento & { lat: number; lng: number; intialDate?: string; finishDate?: string };
type Props = { evento: DrawerEvento; onClose: () => void; onTraceRoute: () => void; isRouteTracing: boolean };
type WhenLabel = { primary: string; secondary: string | null };
/** Sale state read for one event: an answer for a previous pin is never shown (criterion 8). */
type PurchaseResult = { eventId: string; value: DrawerCaseInput["purchase"] };

const DESCRIPTION_LIMIT = 280;
const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const COPIED_MESSAGE = "Endereço copiado.";
const shortDay = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short" });
const shortDayYear = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const dayMonth = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });
const dayMonthYear = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" });
const lineTone: Record<DrawerLineTone, string> = {
  price: "text-foreground",
  free: "text-brand",
  success: "text-emerald-700 dark:text-emerald-300",
  warning: "text-amber-800 dark:text-amber-300",
  danger: "text-destructive",
  muted: "text-muted-foreground",
};

const capitalize = (value: string) => value.charAt(0).toLocaleUpperCase("pt-BR") + value.slice(1);

/**
 * Two short lines that fit 360px: "Sáb., 20 de mar. · 14:00 às 22:00", or for several days "20 de mar. a 22 de mar."
 * with the hours below. The year only appears outside the current year; a non-default timezone goes on the second line.
 * `YYYY-MM-DD` is read as a local calendar day (parseEventDate), so there is no UTC off-by-one.
 */
function describeWhen(start: string, end: string, startTime?: string | null, endTime?: string | null, timezone?: string): WhenLabel {
  const startDate = parseEventDate(start);
  if (!startDate) return { primary: "Data a confirmar", secondary: null };
  const endDate = end && end !== start ? parseEventDate(end) : null;
  const thisYear = new Date().getFullYear();
  const withYear = startDate.getFullYear() !== thisYear || (endDate !== null && endDate.getFullYear() !== thisYear);
  const zone = timezone && timezone !== DEFAULT_TIMEZONE ? `Fuso ${timezone}` : null;
  const join = (hours: string | null) => [hours, zone].filter(Boolean).join(" · ") || null;
  if (!endDate) {
    const day = capitalize((withYear ? shortDayYear : shortDay).format(startDate));
    const hours = startTime ? (endTime ? `${startTime} às ${endTime}` : startTime) : endTime ? `até ${endTime}` : null;
    return { primary: hours ? `${day} · ${hours}` : day, secondary: join(null) };
  }
  const format = withYear ? dayMonthYear : dayMonth;
  const hours = startTime ? (endTime ? `${startTime} às ${endTime}` : `Começa às ${startTime}`) : endTime ? `Termina às ${endTime}` : null;
  return { primary: `${format.format(startDate)} a ${format.format(endDate)}`, secondary: join(hours) };
}

/** Registration answer as the case module reads it; a cancelled registration counts as none. */
function toDrawerRegistration(data: RegistrationState): DrawerRegistration {
  const status = data.registration?.status ?? null;
  return { capacity: data.capacity, confirmedCount: data.confirmedCount, requiresApproval: data.requiresApproval, ticketSale: data.ticketSale, ticketSalesPaused: data.ticketSalesPaused, status: status === "CANCELLED" ? null : status };
}

export default function DrawerEventos({ evento, onClose, onTraceRoute, isRouteTracing }: Props) {
  const desktop = useMediaQuery('(min-width: 768px)');
  const reduceMotion = useReducedMotion();
  const { status: sessionStatus, data: session } = useSession();
  const descriptionId = useId();
  const galleryTitleId = useId();
  const actionsRef = useRef<HTMLDivElement>(null);
  // Keyed by event so switching markers while the drawer is open resets these UI states.
  const eventKey = evento.id || evento.nome;
  const [failedBanner, setFailedBanner] = useState<string | null>(null);
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [registrationSnapshot, setRegistrationSnapshot] = useState<RegistrationSnapshot | null>(null);
  const [purchaseResult, setPurchaseResult] = useState<PurchaseResult | null>(null);
  const handleRegistration = useCallback((snapshot: RegistrationSnapshot) => setRegistrationSnapshot(snapshot), []);

  useEffect(() => {
    if (!copyStatus) return;
    const timer = window.setTimeout(() => setCopyStatus(""), 4000);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);
  useEffect(() => { setCopyStatus(""); }, [eventKey]);
  // Once per opened event; trackMarketing checks the metrics consent itself.
  useEffect(() => { trackMarketing("drawer_open"); }, [eventKey]);

  // Only the answer for the event on screen counts: a previous pin's registration reads as still loading.
  const snapshot = registrationSnapshot && registrationSnapshot.eventId === evento.id ? registrationSnapshot : null;
  const registration: DrawerCaseInput["registration"] = snapshot?.phase === "ready" && snapshot.data
    ? { phase: "ready", data: toDrawerRegistration(snapshot.data) }
    : snapshot?.phase === "error" ? { phase: "error" } : { phase: "loading" };
  const sellsTickets = registration.phase === "ready" && registration.data.ticketSale === true;

  useEffect(() => {
    // Rule 16: the sale state is read only when EventMap sells this event, once per opened event.
    if (!sellsTickets || !evento.id) return;
    const eventId = evento.id;
    let active = true;
    getTicketPurchaseState(eventId)
      .then(result => { if (active) setPurchaseResult({ eventId, value: result.success ? { phase: "ready", state: result.data.state, priceCents: result.data.priceCents } : { phase: "error" } }); })
      .catch(() => { if (active) setPurchaseResult({ eventId, value: { phase: "error" } }); });
    return () => { active = false; };
  }, [evento.id, sellsTickets]);

  const startDate = evento.dataInicio || evento.intialDate || "";
  const endDate = evento.dataFim || evento.finishDate || startDate;
  const when = describeWhen(startDate, endDate, evento.startTime, evento.endTime, evento.timezone);
  const status = evento.status;
  const closed = status === "CANCELLED" || status === "ENDED";
  const isPast = eventIsPast({ dataInicio: startDate, dataFim: endDate, startTime: evento.startTime, endTime: evento.endTime, timezone: evento.timezone }, new Date());
  const purchaseLink = evento.linkParaCompra || "";
  const externalUrl = /^https?:\/\//i.test(purchaseLink) ? purchaseLink : null;
  const viewer: DrawerCaseInput["viewer"] = !evento.userId ? "visitor" : sessionStatus === "loading" ? "loading" : sessionStatus === "authenticated" && session?.user?.id === evento.userId ? "owner" : "visitor";
  const purchase: DrawerCaseInput["purchase"] = !sellsTickets ? { phase: "idle" } : purchaseResult?.eventId === evento.id ? purchaseResult.value : { phase: "loading" };
  const view = drawerCase({ status, isPast, isFree: evento.isFree, priceCents: evento.priceCents, externalUrl, hasPage: Boolean(evento.id), viewer, registration, purchase });
  const priceLabel = evento.isFree ? "Gratuito" : drawerPriceLabel(evento.priceCents) ?? undefined;
  const address = evento.endereco?.trim() ?? "";
  const hasCoordinates = Number.isFinite(evento.lat) && Number.isFinite(evento.lng);
  const showRoute = hasCoordinates && !view.inactive;
  const showBanner = Boolean(evento.banner) && failedBanner !== evento.banner;
  const description = evento.descricao?.trim() ?? "";
  const longDescription = description.length > DESCRIPTION_LIMIT || description.split("\n").length > 4;
  const expanded = expandedFor === eventKey;
  // Rule 8: imported events never borrow the account name (the account imported them, it did not organize them).
  const organizer = evento.organizerName?.trim() || (evento.aiImport ? "" : evento.user?.name?.trim()) || "";
  const category = evento.category?.trim() ?? "";
  const showCategory = Boolean(category) && category.toLocaleLowerCase("pt-BR") !== "outros";
  const gallery = (evento.carrossel ?? []).filter(Boolean);
  const eventHref = evento.id ? '/eventos/' + encodeURIComponent(evento.id) : null;
  // Template link computed locally (no Google API or credentials); only while the event is open.
  const googleCalendarUrl = eventHref && !closed && typeof window !== "undefined"
    ? googleCalendarLink({ nome: evento.nome, descricao: evento.descricao, endereco: evento.endereco, dataInicio: startDate, dataFim: endDate, startTime: evento.startTime, endTime: evento.endTime, timezone: evento.timezone, status }, new URL(eventHref, window.location.origin).href)
    : null;

  async function copyAddress() {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(address);
      setCopyStatus(COPIED_MESSAGE);
    } catch {
      setCopyStatus("Não foi possível copiar. Selecione o endereço e copie manualmente.");
    }
  }

  function traceRoute() {
    trackMarketing("drawer_route_click");
    onTraceRoute();
  }

  /** Rule 13: the footer only leads to the participation block already in the drawer (with its privacy notice). */
  function goToRegistration() {
    const container = actionsRef.current;
    const title = container?.querySelector<HTMLElement>("#registration-title");
    const behavior: ScrollBehavior = reduceMotion ? "auto" : "smooth";
    if (!title) { container?.scrollIntoView({ block: "start", behavior }); return; }
    title.scrollIntoView({ block: "start", behavior });
    title.closest("section")?.querySelector<HTMLElement>("button, a[href]")?.focus({ preventScroll: true });
  }

  const factRow = "flex gap-3 p-4";
  const factIcon = "grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-brand";
  const factLabel = "text-xs font-semibold uppercase tracking-wide text-muted-foreground";
  const inlineAction = "em-motion-press inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
  // Same height whether a label takes one line or wraps to two at 360px (rule 14: the footer never changes height).
  const footerButton = "h-auto min-h-12 min-w-0 whitespace-normal px-3 py-1.5 text-center font-semibold leading-tight";
  const step = animationConfig.staggerStep;

  function footerAction(action: DrawerAction, filled: boolean, close: () => void) {
    const look = filled ? { color: "primary" as const } : { variant: "bordered" as const };
    switch (action.kind) {
      case "loading":
        return <Button key="loading" color="primary" isDisabled aria-busy="true" className={footerButton}>{action.label}</Button>;
      case "buy":
      case "pay":
      case "my_ticket":
      case "request":
        if (!eventHref) return null;
        return <Button key={action.kind} as={Link} href={eventHref + "#ticket-title"} {...look} onPress={action.kind === "buy" || action.kind === "pay" ? () => trackMarketing("drawer_buy_click") : undefined} className={footerButton}>{action.label}</Button>;
      case "external": {
        const label = action.label.replace(/\s*↗\s*$/, "");
        return <Button key="external" as="a" href={purchaseLink} target="_blank" rel="noopener noreferrer" {...look} onPress={() => { trackMarketing("drawer_buy_click"); if (evento.id && hasMetricConsent()) trackEngagement(evento.id, { action: "ticket" }); }} className={footerButton}>
          <span>{label} <span aria-hidden="true">↗</span><span className="sr-only"> no site do organizador (abre em nova aba)</span></span>
        </Button>;
      }
      case "register":
        return <Button key="register" {...look} onPress={goToRegistration} className={footerButton}>{action.label}</Button>;
      case "page":
        if (!eventHref) return null;
        return <Button key="page" as={Link} href={eventHref} {...look} onPress={() => trackMarketing("drawer_page_click")} className={footerButton}>{action.label}</Button>;
      case "close":
        return <Button key="close" {...look} onPress={close} className={footerButton}>{action.label}</Button>;
    }
  }

  return <Drawer
    isOpen={Boolean(evento)}
    onOpenChange={open => { if (!open) onClose(); }}
    placement={desktop ? 'right' : 'bottom'}
    size="lg"
    backdrop="opaque"
    hideCloseButton
    disableAnimation={reduceMotion === true}
    classNames={{ base: `overflow-hidden bg-card text-card-foreground ${desktop ? "" : "max-h-[88dvh] rounded-t-3xl"}` }}
  >
    <DrawerContent>{close => {
      const secondary = view.secondary ? footerAction(view.secondary, false, close) : null;
      const primary = view.primary ? footerAction(view.primary, true, close) : null;
      return <>
      {/* Own close button: HeroUI's default one is labelled in English and sits unreadable over the banner. */}
      <button type="button" onClick={close} aria-label="Fechar detalhes do evento" className="absolute right-3 top-3 z-20 grid h-11 w-11 place-items-center rounded-full border border-border bg-card/90 text-foreground shadow-surface backdrop-blur hover:bg-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        <X aria-hidden="true" className="h-5 w-5" />
      </button>
      <DrawerBody className="min-h-0 gap-0 overflow-y-auto overscroll-contain p-0">
        {/* Phones: at most 150px tall so price, date and place fit above the fold; the artwork stays uncropped (EventArtwork). */}
        <div className="relative aspect-[16/9] max-h-[150px] w-full shrink-0 overflow-hidden bg-primary/10 md:max-h-none">
          {showBanner
            ? <EventArtwork src={evento.banner} onError={() => setFailedBanner(evento.banner)} className="h-full w-full" />
            : <div className="grid h-full w-full place-items-center bg-gradient-to-br from-primary/25 via-primary/10 to-card"><CalendarDays aria-hidden="true" className="h-12 w-12 text-brand" /></div>}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/25 to-transparent" />
          {/* Decorative: the full date is announced in the facts list below. */}
          <div aria-hidden="true" className="absolute left-4 top-4"><EventDateBlock date={startDate} size="md" /></div>
        </div>
        <div className="space-y-5 px-5 pb-6 pt-5 sm:px-6">
          <FadeInView className="space-y-2" stationary>
            {(showCategory || closed) && <div className="flex flex-wrap items-center gap-2">
              {showCategory && <span className="inline-flex rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-brand">{category}</span>}
              {status && closed && <EventStatusBadge status={status} />}
            </div>}
            {/* Two lines at most on screen; the clamp is visual only, so screen readers still read the whole title. */}
            <DrawerHeader as="h2" title={evento.nome} className="block break-words p-0 text-xl font-bold leading-tight tracking-tight md:text-2xl"><span className="line-clamp-2">{evento.nome}</span></DrawerHeader>
            {organizer && <p className="text-sm text-muted-foreground">Por <span className="font-medium text-foreground">{organizer}</span></p>}
            {/* Price or situation in words (never color alone): "R$ 50,00 · Esgotado", "Evento cancelado"… */}
            <p className={`pt-1 text-xl font-bold leading-tight ${lineTone[view.tone]}`}>{view.line}</p>
          </FadeInView>

          <FadeInView delay={step}>
            <dl aria-label="Data e local" className="divide-y divide-border overflow-hidden rounded-2xl border bg-muted/20">
              <div className={factRow}>
                <span aria-hidden="true" className={factIcon.replace("h-10 w-10", "h-9 w-9")}><CalendarDays className="h-5 w-5" /></span>
                <div className="min-w-0 self-center">
                  <dt className="sr-only">Quando</dt>
                  <dd className="font-semibold">{when.primary}</dd>
                  {when.secondary && <dd className="text-sm text-muted-foreground">{when.secondary}</dd>}
                </div>
              </div>
              {(address || hasCoordinates) && <div className={factRow}>
                <span aria-hidden="true" className={factIcon}><MapPin className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <dt className={factLabel}>Onde</dt>
                  {address
                    ? <dd title={address} className="mt-0.5 line-clamp-2 break-words font-semibold">{address}</dd>
                    : <dd className="mt-0.5 text-muted-foreground">Endereço não informado</dd>}
                  {(showRoute || address) && <dd className="mt-2 flex flex-wrap gap-2">
                    {showRoute && <button type="button" onClick={traceRoute} disabled={isRouteTracing} aria-busy={isRouteTracing} className={`${inlineAction} disabled:cursor-wait disabled:opacity-60`}><Navigation aria-hidden="true" className="h-4 w-4" />{isRouteTracing ? "Calculando rota…" : "Traçar rota"}</button>}
                    {address && <button type="button" onClick={() => void copyAddress()} className={inlineAction}>{copyStatus === COPIED_MESSAGE ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}Copiar endereço</button>}
                  </dd>}
                </div>
              </div>}
            </dl>
            <p role="status" className="mt-2 text-sm text-muted-foreground empty:hidden">{copyStatus}</p>
          </FadeInView>

          {description && <FadeInView delay={step * 2}>
            <section aria-labelledby={descriptionId + "-title"}>
              <h3 id={descriptionId + "-title"} className="mb-2 text-base font-semibold">Sobre o evento</h3>
              <p id={descriptionId} className={`whitespace-pre-wrap break-words leading-7 text-muted-foreground ${longDescription && !expanded ? "line-clamp-4" : ""}`}>{description}</p>
              {longDescription && <button type="button" aria-expanded={expanded} aria-controls={descriptionId} onClick={() => setExpandedFor(expanded ? null : eventKey)} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{expanded ? "Ler menos" : "Ler mais"}</button>}
            </section>
          </FadeInView>}

          {evento.id && <FadeInView delay={step * 3}>
            <div ref={actionsRef} className="scroll-mt-4">
              <EventPublicActions ownerId={evento.userId} eventId={evento.id} ticketUrl={view.inactive ? undefined : evento.linkParaCompra} eventStatus={status} isFree={evento.isFree} priceLabel={priceLabel} googleCalendarUrl={googleCalendarUrl} stickyBar={false} city={eventCity(evento.endereco)} hideTicketCta={view.hideBodyTicket} participationClosed={view.inactive} onRegistration={handleRegistration} />
            </div>
          </FadeInView>}

          {gallery.length > 0 && <section aria-labelledby={galleryTitleId}>
            <h3 id={galleryTitleId} className="mb-2 text-base font-semibold">Galeria <span className="font-normal text-muted-foreground">· {gallery.length} {gallery.length === 1 ? "foto" : "fotos"}</span></h3>
            <div role="region" aria-label="Fotos do evento, role para o lado" tabIndex={0} className="-mx-5 overflow-x-auto px-5 pb-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:-mx-6 sm:px-6">
              <ul className="flex snap-x snap-mandatory gap-3">
                {gallery.map((image, index) => <li key={image + index} className="w-40 shrink-0 snap-start sm:w-48">
                  <img src={image} loading="lazy" decoding="async" alt={'Foto ' + (index + 1) + ' de ' + evento.nome} className="aspect-[4/3] w-full rounded-xl bg-muted object-cover" />
                </li>)}
              </ul>
            </div>
          </section>}
        </div>
      </DrawerBody>
      {/* Secondary (bordered) on the left, the only filled button on the right; one column when there is one action. */}
      {(primary || secondary) && <DrawerFooter className={`grid gap-2 border-t border-border bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 ${primary && secondary ? "grid-cols-2" : "grid-cols-1"}`}>
        {secondary}
        {primary}
      </DrawerFooter>}
    </>;
    }}</DrawerContent>
  </Drawer>;
}
