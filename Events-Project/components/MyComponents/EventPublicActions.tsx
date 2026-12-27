"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Bookmark, Share2, CalendarPlus, CircleSlash, Flag, Hourglass, TicketCheck, Users, ExternalLink, BadgeCheck } from "lucide-react";
import { isVisitRef, shareUrl, type VisitRef } from "@/lib/shareText";
import { getFavoriteState, toggleFavorite, setEventReminder, toggleFollow } from "@/app/(actions)/engagement/action";
import CheckInPass from "./CheckInPass";
import { WhatsAppLogo } from "./WhatsAppLogo";
import TicketPurchase, { type TicketApproval, type TicketSaleSnapshot } from "./tickets/TicketPurchase";
import EventPeoplePreview from "./EventPeoplePreview";
import { useEventDetail } from "./event-detail/EventDetailProvider";
import { heroControl } from "./event-detail/heroControl";
import { EventPeople } from "./event-detail/EventPeople";
import { EventFooterBar } from "./event-detail/EventFooterBar";
import { detailCard, detailCta, detailPass, detailPill } from "./event-detail/surface";
import { footerView } from "@/lib/eventFooter";
import { formatTicketAmount } from "@/lib/tickets";
import { inviteToDigest } from "./DigestInvite";
import { hasMetricConsent, METRIC_CONSENT_EVENT } from "@/lib/metricConsent";
import { RegistrationStatusBadge, type RegistrationStatus } from "@/components/ui/status-badge";
import { PopIcon } from "@/components/animations/PopIcon";
import { toast } from "react-toastify";
import { useRegistrationLive } from "@/hooks/useRegistrationLive";
import { useSocketStatus } from "@/context/SocketContext";

// PENDING / APPROVED / REJECTED exist only on events where the organizer approves each participant (requiresApproval).
type Registration = { id: string; status: RegistrationStatus; createdAt: string; checkedInAt: string | null };
export type RegistrationState = { capacity: number | null; confirmedCount: number; waitingCount: number; registration: Registration | null; requiresApproval?: boolean; ticketSale?: boolean; ticketSalesPaused?: boolean };
type RequestStatus = Extract<RegistrationStatus, "PENDING" | "APPROVED" | "REJECTED">;
const requestStatusOf = (status: RegistrationStatus | undefined): RequestStatus | null => status === "PENDING" || status === "APPROVED" || status === "REJECTED" ? status : null;
type ApiError = { message?: string };
// Action results are shown as toasts; toastId keyed by text avoids stacking the same message twice.
const notify = (text: string, type: "success" | "error" | "info") => { if (text) toast(text, { type, toastId: `event-actions:${text}` }); };
// fetch rejects with TypeError when offline; only messages written by us reach the user.
const actionError = (error: unknown, fallback: string) => error instanceof TypeError ? "Sem conexão. Verifique sua internet e tente novamente." : error instanceof Error && error.name === "Error" && error.message ? error.message : fallback;
// Every registration answer ends in a message, including an OK whose status did not change.
function registrationOutcome(method: "POST" | "DELETE", previous: RegistrationStatus | undefined, next: RegistrationStatus | undefined, wasRequest: boolean): { text: string; type: "success" | "error" } {
  if (method === "DELETE") return !next || next === "CANCELLED" ? { text: wasRequest ? "Pedido cancelado." : "Inscrição cancelada.", type: "success" } : { text: "Sua inscrição continua ativa. Atualize a página e tente novamente.", type: "error" };
  const unchanged = previous === next;
  switch (next) {
    case "PENDING": return { text: unchanged ? "Seu pedido já foi enviado e aguarda a resposta da organização." : "Pedido enviado. Avisaremos quando a organização responder.", type: "success" };
    case "APPROVED": return { text: "Sua participação já está aprovada. Compre seu ingresso para garantir a vaga.", type: "success" };
    case "CONFIRMED": return { text: unchanged ? "Sua presença já estava confirmada." : "Presença confirmada.", type: "success" };
    case "WAITLISTED": return { text: unchanged ? "Você já está na lista de espera." : "Você entrou na lista de espera. Avisaremos se surgir uma vaga.", type: "success" };
    case "CHECKED_IN": return { text: "Sua entrada neste evento já foi registrada.", type: "success" };
    case "REJECTED": return { text: "Sua participação não foi aprovada pela organização deste evento.", type: "error" };
    default: return { text: "Não foi possível confirmar sua inscrição. Atualize a página e tente novamente.", type: "error" };
  }
}

// Compared before applying a background read, so an identical answer changes nothing on screen.
const registrationSnapshot = (state: RegistrationState) => JSON.stringify([state.capacity, state.confirmedCount, state.waitingCount, state.requiresApproval, state.ticketSale, state.ticketSalesPaused, state.registration?.id, state.registration?.status, state.registration?.checkedInAt]);
/** Discreet notice for a change made by someone else while this page is open. */
function remoteChangeNotice(previous: RegistrationStatus | undefined, next: RegistrationStatus | undefined): string {
  if (!previous || !next || previous === next) return "";
  if (next === "REJECTED") return previous === "PENDING" ? "Sua participação não foi aprovada pela organização deste evento." : "A organização removeu sua participação neste evento.";
  if (previous === "REJECTED") return next === "APPROVED" ? "A organização readmitiu você. Compre seu ingresso para garantir a vaga." : next === "WAITLISTED" ? "A organização readmitiu você na lista de espera." : next === "CONFIRMED" ? "A organização readmitiu você. Sua presença está confirmada." : "";
  if (previous === "PENDING") return next === "APPROVED" ? "Sua participação foi aprovada. Compre seu ingresso para garantir a vaga." : next === "WAITLISTED" ? "Sua participação foi aprovada e você está na lista de espera." : next === "CONFIRMED" ? "Sua participação foi aprovada. Presença confirmada." : "";
  if (previous === "WAITLISTED" && next === "CONFIRMED") return "Abriu uma vaga: sua presença foi confirmada.";
  if (next === "CHECKED_IN") return "Sua entrada foi registrada.";
  return "";
}

export const registrationPrivacyNotice = "Ao confirmar, seu nome e e-mail ficam visíveis para a organização do evento.";
export const approvalPrivacyNotice = "Ao pedir para participar, seu nome e e-mail ficam visíveis para a organização do evento.";
/** One-line version for the fixed bar on phones (next to the confirm/request button), followed by "Saiba mais". */
export const stickyPrivacyNotice = "Nome e e-mail ficam visíveis à organização.";

/** What the drawer reads to pick its footer (lib/eventDrawerCase): which event, and whether the registration answer arrived. */
export type RegistrationSnapshot = { eventId: string; phase: "loading" | "error" | "ready"; data: RegistrationState | null };

type EventPublicActionsProps = { eventId: string; ticketUrl?: string; eventStatus?: string; isFree?: boolean; priceLabel?: string; googleCalendarUrl?: string | null; /** Fixed mobile CTA bar for the full event page; pass false inside drawers or overlays. */ stickyBar?: boolean; /** Set when EventMap sells this event's tickets (Pix): replaces the free registration with the checkout. */ ticketSale?: { priceCents: number }; /** Resolved on the server by the event page, so participation actions never flash for the organizer. */ viewerIsOwner?: boolean; /** For client-only surfaces: compared with the session user once it loads. */ ownerId?: string | null; /** Share message built on the server (lib/shareText). Drawers/modals may omit it and keep the generic text. */ shareText?: string; /** Event name used as the share title. */ shareTitle?: string; /** Drawer only: its footer already offers the purchase, so the body hides its own buy link (EventMap checkout or the paid external link). */ hideTicketCta?: boolean; /** Drawer only: the event already happened, so no registration or purchase is offered (the status may still say PUBLISHED). */ participationClosed?: boolean; /** Drawer only: receives every registration answer, tagged with its event. */ onRegistration?: (snapshot: RegistrationSnapshot) => void; /** "Campinas, SP" (eventCity of the address): offered once in the weekend-digest invite after saving or confirming. */ city?: string | null; /** Event page only: what the clock says, whatever the stored status is (server time, event's timezone). */ timing?: { /** Already started: the server refuses new registrations. */ closed: boolean; /** Already over. */ past: boolean } };

const FALLBACK_SHARE_TITLE = "Evento no EventMap";
export const trackEngagement = (eventId: string, payload: { action: "view" | "ticket" | "share"; ref?: VisitRef }) => { void fetch('/api/event-engagement/' + encodeURIComponent(eventId), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), keepalive: true }).catch(() => undefined); };

export default function EventPublicActions({ eventId, ticketUrl, eventStatus, isFree, priceLabel, googleCalendarUrl, stickyBar = true, ticketSale, viewerIsOwner, ownerId, shareText, shareTitle, city, hideTicketCta = false, participationClosed = false, onRegistration, timing }: EventPublicActionsProps) {
  const { status, data: session } = useSession();
  // Set only on the event page: Salvar and Compartilhar move to its image. Null in drawers, modals and the admin review.
  const detail = useEventDetail();
  const socketConnected = useSocketStatus();
  const isOwner = viewerIsOwner ?? (status === "authenticated" && Boolean(ownerId) && session?.user?.id === ownerId);
  // Without a server answer, participation stays hidden until the session says who is viewing.
  const ownershipPending = viewerIsOwner === undefined && Boolean(ownerId) && status === "loading";
  const showParticipation = !isOwner && !ownershipPending;
  const [saved, setSaved] = useState(false);
  // Incremented only after a confirmed user action, so loading the saved state never animates.
  const [savePulse, setSavePulse] = useState(0);
  const [registrationPulse, setRegistrationPulse] = useState(0);
  const [reminder, setReminder] = useState<number | null>(null);
  const [registration, setRegistration] = useState<RegistrationState | null>(null);
  const [registrationLoading, setRegistrationLoading] = useState(true);
  const [registrationPending, setRegistrationPending] = useState(false);
  const [registrationError, setRegistrationError] = useState("");
  // Bumped after a registration change so the ticket panel re-reads its purchase state (approval gate).
  const [ticketRefresh, setTicketRefresh] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("INCORRECT_INFORMATION");
  const [reportDetails, setReportDetails] = useState("");
  const [reportPending, setReportPending] = useState(false);
  const [pending, startTransition] = useTransition();
  const panelRef = useRef<HTMLDivElement>(null);
  // Latest applied state and read order: an answer older than the last confirmed action is dropped.
  const registrationRef = useRef<RegistrationState | null>(null);
  // Event the shown registration belongs to: when eventId changes, the previous answer is never reported as the new one.
  const registrationEvent = useRef<string | null>(null);
  const changingRegistration = useRef(false);
  const registrationRead = useRef(0);
  const registrationApplied = useRef(0);
  const registrationFloor = useRef(0);
  const visitOrigin = useRef<{ eventId: string; ref: VisitRef | null } | null>(null);
  const viewRecorded = useRef<string | null>(null);
  const [panelOutOfView, setPanelOutOfView] = useState(false);
  const [ticketSaleState, setTicketSaleState] = useState<TicketSaleSnapshot | null>(null);
  const onEventPage = detail !== null;
  useEffect(() => {
    // The mobile CTA bar appears only after the full actions panel scrolls away, so actions never show twice.
    const panel = panelRef.current;
    if (!panel || typeof IntersectionObserver === "undefined") return;
    // On the event page the bar stays until the panel is well on screen: a panel peeking at the bottom has no button in reach.
    const observer = new IntersectionObserver(([entry]) => setPanelOutOfView(!entry.isIntersecting), onEventPage ? { rootMargin: "-76px 0px -40% 0px" } : undefined);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [onEventPage]);
  useEffect(() => {
    // Read once per event into a ref: where the visit came from (?ref=share from a shared link, ?ref=digest from the
    // weekend e-mail). The marker is then removed from the address bar, so a reload or a new share never repeats it.
    // The ref survives the second effect run of StrictMode (dev), which would otherwise find the marker already gone.
    // With consent granted later, the visit keeps its origin. Only on the event page itself: drawers and modals
    // elsewhere never touch the URL.
    if (visitOrigin.current?.eventId !== eventId) {
      const onEventPage = window.location.pathname === "/eventos/" + encodeURIComponent(eventId);
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref");
      visitOrigin.current = { eventId, ref: onEventPage && isVisitRef(ref) ? ref : null };
      if (onEventPage && params.has("ref")) {
        params.delete("ref");
        const query = params.toString();
        window.history.replaceState(window.history.state, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
      }
    }
    const visitRef = visitOrigin.current.ref;
    // Idempotent: one view per event per mount, however many times the effect or the consent event runs.
    const recordView = () => {
      if (viewRecorded.current === eventId || !hasMetricConsent()) return;
      viewRecorded.current = eventId;
      trackEngagement(eventId, visitRef ? { action: "view", ref: visitRef } : { action: "view" });
    };
    recordView();
    window.addEventListener(METRIC_CONSENT_EVENT, recordView);
    return () => window.removeEventListener(METRIC_CONSENT_EVENT, recordView);
  }, [eventId]);
  useEffect(() => {
    let active = true;
    if (status !== "authenticated") { setSaved(false); setReminder(null); return; }
    getFavoriteState(eventId).then(result => { if (active) { setSaved(result.saved); setReminder(result.reminderMinutes); } }).catch(() => { if (active) notify("Não foi possível consultar sua agenda.", "error"); });
    return () => { active = false; };
  }, [eventId, status, session?.user?.id]);
  useEffect(() => {
    if (!showParticipation) { setRegistrationLoading(false); return; }
    const controller = new AbortController();
    registrationFloor.current = registrationRead.current;
    const read = ++registrationRead.current;
    registrationRef.current = null;
    setRegistrationLoading(true);
    fetch(`/api/events/${encodeURIComponent(eventId)}/registration`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Não foi possível consultar as vagas.");
        return response.json() as Promise<RegistrationState>;
      })
      .then((result) => { if (read < registrationApplied.current) return; registrationApplied.current = read; registrationRef.current = result; registrationEvent.current = eventId; setRegistration(result); setRegistrationError(""); })
      .catch(() => { if (!controller.signal.aborted) setRegistrationError("Não foi possível consultar as vagas. Tente atualizar a página."); })
      .finally(() => { if (!controller.signal.aborted) setRegistrationLoading(false); });
    return () => controller.abort();
  }, [eventId, status, session?.user?.id, showParticipation]);
  const refreshRegistrationLive = useCallback(async () => {
    if (changingRegistration.current) return;
    const read = ++registrationRead.current;
    const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/registration`, { cache: "no-store" });
    if (!response.ok) return;
    const next = await response.json().catch(() => null) as RegistrationState | null;
    if (!next || typeof next.confirmedCount !== "number" || changingRegistration.current || read <= registrationFloor.current || read < registrationApplied.current) return;
    registrationApplied.current = read;
    setRegistrationError("");
    const previous = registrationRef.current;
    if (previous && registrationSnapshot(previous) === registrationSnapshot(next)) return;
    registrationRef.current = next;
    registrationEvent.current = eventId;
    setRegistration(next);
    if (!previous) return;
    setTicketRefresh(value => value + 1);
    notify(remoteChangeNotice(previous.registration?.status, next.registration?.status), "info");
  }, [eventId]);
  async function changeRegistration(method: "POST" | "DELETE") {
    if (changingRegistration.current) return;
    changingRegistration.current = true;
    setRegistrationPending(true);
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/registration`, { method });
      const result = await response.json().catch(() => ({})) as ApiError;
      registrationFloor.current = registrationRead.current;
      if (!response.ok) throw new Error(result.message || "Não foi possível atualizar sua inscrição.");
      const previousStatus = registration?.registration?.status;
      const wasRequest = Boolean(registration?.requiresApproval) || requestStatusOf(previousStatus) !== null;
      // The change is already saved here: a failed re-read must not suggest trying again.
      const latest = await fetch(`/api/events/${encodeURIComponent(eventId)}/registration`, { cache: "no-store" }).catch(() => null);
      const next = latest?.ok ? await latest.json().catch(() => null) as RegistrationState | null : null;
      if (!next) throw new Error("Inscrição alterada. Atualize a página para conferir o estado.");
      registrationRef.current = next;
      registrationEvent.current = eventId;
      setRegistration(next);
      setTicketRefresh(value => value + 1);
      const outcome = registrationOutcome(method, previousStatus, next.registration?.status, wasRequest);
      if (method === "POST" && outcome.type === "success" && previousStatus !== next.registration?.status) setRegistrationPulse(value => value + 1);
      notify(outcome.text, outcome.type);
      if (method === "POST" && next.registration?.status === "CONFIRMED" && previousStatus !== "CONFIRMED") void inviteToDigest(city);
    } catch (error) {
      notify(actionError(error, "Não foi possível atualizar sua inscrição."), "error");
    } finally {
      changingRegistration.current = false;
      setRegistrationPending(false);
    }
  }
  async function submitReport() {
    setReportPending(true);
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reportReason, details: reportDetails.trim() }),
      });
      const result = await response.json().catch(() => ({})) as ApiError;
      if (!response.ok) throw new Error(result.message || "Não foi possível enviar a denúncia.");
      notify("Denúncia enviada para análise. Obrigado por nos avisar.", "success");
      setReportDetails("");
      setReportOpen(false);
    } catch (error) {
      notify(actionError(error, "Não foi possível enviar a denúncia."), "error");
    } finally {
      setReportPending(false);
    }
  }
  // Counted only after a completed share, only with metrics consent (same rule as trackTicket).
  const trackShare = () => { if (hasMetricConsent()) trackEngagement(eventId, { action: "share" }); };
  async function share() {
    const url = shareUrl(window.location.origin, eventId);
    try {
      if (navigator.share) await navigator.share(shareText ? { title: shareTitle || FALLBACK_SHARE_TITLE, text: shareText, url } : { title: shareTitle || FALLBACK_SHARE_TITLE, url });
      else { await navigator.clipboard.writeText(shareText ? shareText + "\n" + url : url); notify(shareText ? "Mensagem e link copiados" : "Link do evento copiado.", "success"); }
      trackShare();
    }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) notify("Não foi possível compartilhar. Copie o endereço desta página.", "error"); }
  }
  // Desktop only: on phones the native share sheet already offers WhatsApp.
  const shareOnWhatsApp = () => {
    const url = shareUrl(window.location.origin, eventId);
    // With noopener the browser returns no window handle, so opening WhatsApp counts as the share.
    window.open("https://wa.me/?text=" + encodeURIComponent((shareText ? shareText + "\n" : "") + url), "_blank", "noopener,noreferrer");
    trackShare();
  };
  const toggleSave = () => startTransition(async () => { try { const result = await toggleFavorite(eventId); notify(result.message, result.success ? "success" : "error"); if (result.success && typeof result.saved === "boolean") { setSaved(result.saved); if (result.saved) { setSavePulse(value => value + 1); void inviteToDigest(city); } else setReminder(null); } } catch { notify("Não foi possível salvar. Tente novamente.", "error"); } });
  const loginHref = `/login?callbackUrl=${encodeURIComponent(`/eventos/${eventId}`)}`;
  const hasExternalTickets = Boolean(ticketUrl && /^https?:\/\//i.test(ticketUrl));
  const trackTicket = () => { if (hasMetricConsent()) trackEngagement(eventId, { action: "ticket" }); };
  const registrationOpen = !participationClosed && eventStatus !== "CANCELLED" && eventStatus !== "ENDED";
  // Visitors only need seat counters; signed-in people also get socket signals, so polling is just a fallback.
  useRegistrationLive({ refresh: refreshRegistrationLive, intervalMs: status !== "authenticated" ? 60000 : socketConnected ? 20000 : 15000, enabled: showParticipation && registrationOpen && status !== "loading" });
  const activeRegistration = registration?.registration && registration.registration.status !== "CANCELLED" ? registration.registration : null;
  const waitlistOnly = Boolean(registration && registration.capacity !== null && registration.confirmedCount >= registration.capacity);
  // Drawers/modals don't pass ticketSale; when EventMap sells this event's tickets they link to the checkout instead of the free RSVP.
  const sellsElsewhere = !ticketSale && Boolean(registration?.ticketSale);
  // EventMap sells this event but payments are paused: neither checkout nor free RSVP.
  const salesPaused = !ticketSale && Boolean(registration?.ticketSalesPaused);
  const canRegister = registrationOpen && !registrationLoading && Boolean(registration) && !activeRegistration && !sellsElsewhere && !salesPaused;
  // Organizer approval: the visitor asks to participate; paid events unlock the purchase only after APPROVED.
  const requiresApproval = Boolean(registration?.requiresApproval);
  const requestStatus = requestStatusOf(registration?.registration?.status);
  const joinLabel = requiresApproval ? "Pedir para participar" : waitlistOnly ? "Entrar na lista de espera" : "Confirmar presença";
  const joiningLabel = requiresApproval ? "Enviando pedido..." : "Confirmando...";
  const privacyNotice = requiresApproval ? approvalPrivacyNotice : null;
  const button = detail ? detailPill : "em-motion-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold hover:border-primary/50 hover:bg-primary/[0.06] disabled:cursor-wait disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
  // Mobile: equal-width two-column grid with short labels; from sm up the original inline buttons.
  const tile = `${button.replace(" px-4 ", " px-2 sm:px-4 ")} min-w-0 flex-1 basis-[calc(50%-0.25rem)] whitespace-nowrap sm:flex-none sm:basis-auto sm:whitespace-normal`;
  const iconButton = button.replace(" px-4 ", " w-11 shrink-0 px-0 ");
  const primaryButton = detail ? detailCta : `${button} border-cta bg-cta text-cta-foreground hover:!border-cta hover:!bg-cta hover:brightness-105`;
  // Phones outside the event page: the fixed bar holds the only filled action; the same actions in the body turn outline.
  // Drawers (no fixed bar) and sm and up keep the filled buttons. On the event page the bar leaves when this panel arrives.
  const bodyAction = stickyBar && !detail ? "max-sm:border-primary max-sm:bg-transparent max-sm:text-brand max-sm:hover:bg-primary/[0.06]" : "";
  const privacyLink = detail ? "font-medium text-foreground underline underline-offset-4" : "font-medium text-brand underline-offset-4 hover:underline";
  const requestButton = <button type="button" disabled={registrationPending} onClick={() => void changeRegistration("POST")} className={primaryButton}>{registrationPending ? joiningLabel : "Pedir para participar"}</button>;
  const cancelRequestButton = <button type="button" disabled={registrationPending} onClick={() => void changeRegistration("DELETE")} className={button}>{registrationPending ? "Atualizando..." : "Cancelar pedido"}</button>;
  // Status of a request, paired with an icon and text (never color alone).
  const requestNotice = requestStatus === "PENDING"
    ? <div className="space-y-1"><p role="status" className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-800 dark:text-amber-300"><PopIcon pulse={registrationPulse}><Hourglass aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /></PopIcon><span>Pedido enviado — aguardando aprovação da organização</span></p><p className="text-sm leading-6 text-muted-foreground">Você recebe um aviso quando a organização responder.</p></div>
    : requestStatus === "REJECTED"
      ? <p role="status" className="flex items-start gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm text-muted-foreground"><CircleSlash aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><span>Sua participação não foi aprovada pela organização deste evento.</span></p>
      : requestStatus === "APPROVED"
        ? <p role="status" className="flex items-start gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><BadgeCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><span>Participação aprovada — compre seu ingresso</span></p>
        : null;
  // Paid approval events: the ticket panel shows this instead of the buy button until the request is approved.
  const ticketApproval: TicketApproval | undefined = requiresApproval ? {
    notice: requestStatus === "APPROVED" ? requestNotice : null,
    action: registrationLoading && !registration ? <p role="status" className="text-sm text-muted-foreground">Consultando sua inscrição...</p>
      : registrationError && !registration ? <p role="alert" className="text-sm text-destructive">{registrationError}</p>
        : requestStatus === "PENDING" ? <>{requestNotice}{cancelRequestButton}</>
          : requestStatus === "REJECTED" ? requestNotice
            : <>
              <p className="text-sm leading-6 text-muted-foreground">A organização aprova cada participante. Peça para participar: a compra do ingresso é liberada depois da aprovação.</p>
              {requestButton}
              <p className="text-xs leading-5 text-muted-foreground">{approvalPrivacyNotice} <Link href="/privacidade" className={privacyLink}>Saiba mais</Link></p>
            </>,
  } : undefined;
  const stickyAction = ticketSale && registrationOpen
    ? activeRegistration && requestStatus !== "APPROVED" ? null : <a href="#ticket-title" className={`${button} shrink-0 border-primary bg-primary text-primary-foreground`}>{requiresApproval && requestStatus !== "APPROVED" ? "Pedir para participar" : "Comprar ingresso"}</a>
    : canRegister
    ? status === "authenticated"
      ? <button type="button" disabled={registrationPending} onClick={() => void changeRegistration("POST")} className={`${button} shrink-0 border-primary bg-primary text-primary-foreground hover:bg-primary/90`}>{registrationPending ? joiningLabel : requiresApproval ? "Pedir para participar" : waitlistOnly ? "Entrar na lista de espera" : "Confirmar presença"}</button>
      : status === "unauthenticated" ? <Link href={loginHref} className={`${button} shrink-0 border-primary bg-primary text-primary-foreground`}>{requiresApproval ? "Pedir para participar" : "Confirmar presença"}</Link> : null
    : registrationOpen && hasExternalTickets && !isFree
      ? <a href={ticketUrl} target="_blank" rel="noopener noreferrer" onClick={trackTicket} className={`${button} shrink-0 border-primary bg-primary text-primary-foreground`}><span aria-hidden="true" className="sm:hidden">Ingresso ↗</span><span className="max-sm:sr-only">Comprar ingresso ↗</span><span className="sr-only"> no site do organizador (abre em nova aba)</span></a>
      : registrationOpen && hasExternalTickets
        ? <a href={ticketUrl} target="_blank" rel="noopener noreferrer" onClick={trackTicket} className={`${button} shrink-0 border-primary bg-primary text-primary-foreground`}>Ver acesso ↗<span className="sr-only"> no site do organizador (abre em nova aba)</span></a>
        : null;
  useEffect(() => {
    if (!onRegistration) return;
    const current = registrationEvent.current === eventId ? registration : null;
    onRegistration({ eventId, phase: registrationLoading ? "loading" : current ? "ready" : registrationError ? "error" : "loading", data: registrationLoading ? null : current });
  }, [onRegistration, eventId, registration, registrationLoading, registrationError]);
  // The event page has its own bar (EventFooterBar), with every state decided in lib/eventFooter.
  const footer = detail && showParticipation && stickyBar ? footerView({
    status: eventStatus, past: Boolean(timing?.past), registrationClosed: Boolean(timing?.closed), isFree, priceLabel, external: hasExternalTickets,
    registration: registrationLoading || status === "loading" ? { phase: "loading" } : registration ? { phase: "ready", data: { status: registration.registration?.status ?? null, requiresApproval, capacity: registration.capacity, confirmedCount: registration.confirmedCount, salesPaused, sellsElsewhere } } : { phase: "error" },
    sale: ticketSale ? ticketSaleState?.phase === "ready" ? { phase: "ready", state: ticketSaleState.state, price: formatTicketAmount(ticketSaleState.amountCents) } : { phase: ticketSaleState?.phase ?? "loading" } : null,
  }) : null;
  // After the event the panel has no action of its own, so the bar does not wait for it to leave.
  const showFooter = footer !== null && (panelOutOfView || Boolean(timing?.past) || eventStatus === "ENDED");
  const showStickyBar = showParticipation && stickyBar && panelOutOfView && !detail && (Boolean(stickyAction) || Boolean(activeRegistration && registrationOpen));
  useEffect(() => {
    // The global footer reads this variable to stay clear of the fixed bar (mobile only, see ClientProviders).
    if (!showStickyBar) return;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--event-cta-space", "8rem");
    return () => { rootStyle.removeProperty("--event-cta-space"); };
  }, [showStickyBar]);
  const pageShortcuts = detail?.slots.hero && createPortal(<>
    {/* While the session loads it is the same button, still without an action: a signed-in person never sees the sign-in link. */}
    {status === "unauthenticated"
      ? <Link href={loginHref} aria-label="Entrar para salvar" className={heroControl}><Bookmark aria-hidden="true" className="h-5 w-5" /></Link>
      : <button type="button" disabled={pending} aria-disabled={status === "loading" || undefined} aria-pressed={saved} aria-label={saved ? "Salvo na minha agenda" : "Salvar evento"} onClick={status === "authenticated" ? toggleSave : undefined} className={heroControl}><PopIcon pulse={savePulse}><Bookmark aria-hidden="true" className={saved ? "h-5 w-5 fill-current" : "h-5 w-5"} /></PopIcon></button>}
    <button type="button" aria-label="Compartilhar evento" onClick={() => void share()} className={heroControl}><Share2 aria-hidden="true" className="h-5 w-5" /></button>
  </>, detail.slots.hero);
  const compactShare = detail?.slots.compact && createPortal(<button type="button" aria-label="Compartilhar evento" onClick={() => void share()} className={heroControl}><Share2 aria-hidden="true" className="h-5 w-5" /></button>, detail.slots.compact);
  const goingStatus = activeRegistration?.status === "CONFIRMED" || activeRegistration?.status === "CHECKED_IN";
  const pagePeople = detail?.slots.people && eventStatus !== "CANCELLED" && createPortal(<EventPeople confirmed={registration?.confirmedCount ?? 0} going={goingStatus} viewer={{ name: session?.user?.name || "Você", image: session?.user?.image ?? null }}>{eventStatus === "PUBLISHED" && <EventPeoplePreview eventId={eventId} />}</EventPeople>, detail.slots.people);
  return <div ref={panelRef} className="space-y-3">
    {pageShortcuts}
    {compactShare}
    {pagePeople}
    {showParticipation && ticketSale && registrationOpen && <TicketPurchase eventId={eventId} priceCents={ticketSale.priceCents} approval={ticketApproval} refreshKey={ticketRefresh} onState={setTicketSaleState} />}
    {showParticipation && sellsElsewhere && registrationOpen && !hideTicketCta && <Link href={`/eventos/${encodeURIComponent(eventId)}#ticket-title`} className={detail ? `${detailCta} w-full` : `${button} w-full border-primary bg-primary text-primary-foreground hover:bg-primary/90`}><TicketCheck aria-hidden="true" className="h-4 w-4" />{activeRegistration && !requestStatus ? "Ver meu ingresso" : requiresApproval && requestStatus !== "APPROVED" ? requestStatus ? "Ver meu pedido" : "Pedir para participar" : `Comprar ingresso${priceLabel ? ` · ${priceLabel}` : ""}`}</Link>}
    {showParticipation && salesPaused && registrationOpen && !activeRegistration && <p role="status" className={detail ? `${detailCard} flex items-start gap-2 text-sm leading-6` : "flex items-start gap-2 rounded-2xl border bg-muted/30 p-4 text-sm leading-6"}><TicketCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />As vendas deste evento estão pausadas no momento.</p>}
    {ownershipPending && <p role="status" className="rounded-[18px] border bg-muted/30 p-4 text-sm text-muted-foreground">Carregando opções do evento...</p>}
    {showParticipation && !ticketSale && !sellsElsewhere && !salesPaused && eventStatus !== "CANCELLED" && eventStatus !== "ENDED" && !participationClosed && <section aria-labelledby="registration-title" className={detail ? detailCard : "rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5"}>
      <div className="flex items-start gap-3"><Users aria-hidden="true" className={detail ? "mt-0.5 h-5 w-5 shrink-0" : "mt-0.5 h-5 w-5 text-brand"} /><div><h2 id="registration-title" className="font-semibold">Participar deste evento</h2><p className="mt-1 text-sm text-muted-foreground">{requiresApproval ? `A organização aprova cada participante. Peça para participar e acompanhe a resposta aqui.${hasExternalTickets && !isFree ? " A compra e as regras do ingresso ficam no site do organizador." : ""}` : isFree ? "Inscrição gratuita pelo EventMap. Confirme sua presença e acompanhe sua inscrição aqui." : hasExternalTickets ? "Confirme sua presença no EventMap. A compra e as regras do ingresso ficam no site do organizador; esta confirmação não substitui o ingresso." : "Confirme sua presença no EventMap. Consulte as informações do organizador sobre ingresso e acesso."}</p></div></div>
      {registrationLoading ? <p role="status" className="mt-4 text-sm text-muted-foreground">Consultando vagas...</p> : registrationError && !registration ? <p role="alert" className="mt-4 text-sm text-destructive">{registrationError}</p> : registration && <div className="mt-4 space-y-3">
        <p className="text-sm text-muted-foreground">{registration.confirmedCount} {registration.confirmedCount === 1 ? "presença confirmada" : "presenças confirmadas"}{registration.capacity !== null ? ` de ${registration.capacity} ${registration.capacity === 1 ? "vaga" : "vagas"}` : ""}{registration.waitingCount > 0 ? ` · ${registration.waitingCount} na lista de espera` : ""}</p>
        {registration.registration?.status === "CONFIRMED" || registration.registration?.status === "CHECKED_IN" ? <p role="status" className="inline-flex items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><PopIcon pulse={registrationPulse}><TicketCheck className="h-4 w-4" /></PopIcon>{registration.registration.status === "CHECKED_IN" ? "Entrada registrada" : "Presença confirmada"}</p> : registration.registration?.status === "WAITLISTED" ? <p role="status" className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-800 dark:text-amber-300">Você está na lista de espera. Avisaremos se surgir uma vaga.</p> : requestNotice}
        {registration.registration?.status === "CONFIRMED" && <p className="text-sm leading-6 text-muted-foreground">{hasExternalTickets && !isFree ? "Próximo passo: confira e adquira seu ingresso no site do organizador. Você pode consultar sua presença e o passe do EventMap nesta página." : "Próximo passo: consulte seu passe abaixo e confira o local e o horário do evento. Volte a esta página para acompanhar sua inscrição."}</p>}
        {status === "authenticated" && registration.registration?.status === "CONFIRMED" && (detail ? <div className={detailPass}><CheckInPass key={session?.user?.id} eventId={eventId} /></div> : <CheckInPass key={session?.user?.id} eventId={eventId} />)}
        {status === "authenticated" ? registration.registration?.status === "CHECKED_IN" || requestStatus === "REJECTED" ? null : requestStatus ? cancelRequestButton : registration.registration && registration.registration.status !== "CANCELLED" ? <button type="button" disabled={registrationPending} onClick={() => void changeRegistration("DELETE")} className={button}>{registrationPending ? "Atualizando..." : "Cancelar inscrição"}</button> : timing?.closed ? <p role="status" className="text-sm font-semibold">Inscrições encerradas</p> : <button type="button" disabled={registrationPending} onClick={() => void changeRegistration("POST")} className={detail ? detailCta : `${button} bg-primary text-primary-foreground hover:bg-primary/90 ${bodyAction}`}>{registrationPending ? joiningLabel : joinLabel}</button> : timing?.closed ? <p role="status" className="text-sm font-semibold">Inscrições encerradas</p> : <Link href={loginHref} className={detail ? detailCta : `${button} bg-primary text-primary-foreground ${bodyAction}`}>{requiresApproval ? "Entre para pedir para participar" : "Entre para confirmar presença"}</Link>}
        {!activeRegistration && !timing?.closed && <p className="text-xs leading-5 text-muted-foreground">{privacyNotice ?? <>{registrationPrivacyNotice}</>} <Link href="/privacidade" className={privacyLink}>Saiba mais</Link></p>}
      </div>}
      {registrationError && registration && <p role="alert" className="mt-3 text-sm text-destructive">{registrationError}</p>}
    </section>}
    {!detail && eventStatus === "PUBLISHED" && <EventPeoplePreview eventId={eventId} />}
    <div className="flex flex-wrap gap-2">
      {!detail && <>{status === "authenticated" ? <button type="button" disabled={pending} aria-pressed={saved} className={tile} onClick={toggleSave}><PopIcon pulse={savePulse}><Bookmark className={saved ? "h-4 w-4 fill-current" : "h-4 w-4"} /></PopIcon><span className="sm:hidden">{saved ? "Salvo" : "Salvar"}</span><span className="hidden sm:inline">{saved ? "Salvo na minha agenda" : "Salvar evento"}</span></button> : <Link className={tile} href={loginHref}><Bookmark className="h-4 w-4 sm:hidden" aria-hidden="true" /><span className="sm:hidden">Salvar<span className="sr-only"> (entrar na conta)</span></span><span className="hidden sm:inline">Entrar para salvar</span></Link>}
      <button type="button" onClick={() => void share()} className={tile}><Share2 className="h-4 w-4" aria-hidden="true" />Compartilhar</button></>}
      <button type="button" onClick={shareOnWhatsApp} className={`${button} hidden sm:inline-flex`}><WhatsAppLogo className="h-4 w-4" />WhatsApp<span className="sr-only"> (abre em nova aba)</span></button>
      {/* The event page offers both calendars in its date card. */}
      {!detail && <a className={tile} href={'/api/event-calendar/' + encodeURIComponent(eventId)}><CalendarPlus className="h-4 w-4" aria-hidden="true" /><span className="sm:hidden">Calendário<span className="sr-only"> (arquivo .ics)</span></span><span className="hidden sm:inline">Adicionar ao calendário (.ics)</span></a>}
      {googleCalendarUrl && <a className={tile} href={googleCalendarUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" aria-hidden="true" /><span aria-hidden="true"><span className="sm:hidden">Google</span><span className="hidden sm:inline">Google Agenda</span></span><span className="sr-only">Google Agenda (abre em nova aba)</span></a>}
      {showParticipation && ticketUrl && /^https?:\/\//i.test(ticketUrl) && !participationClosed && !(hideTicketCta && !isFree) && <a className={detail ? `${button} order-first basis-full sm:order-none sm:basis-auto` : `${button} order-first basis-full bg-primary text-primary-foreground sm:order-none sm:basis-auto ${bodyAction}`} href={ticketUrl} target="_blank" rel="noopener noreferrer" onClick={trackTicket}>{isFree ? "Consultar acesso no site do organizador ↗" : "Comprar ingresso no site do organizador ↗"}</a>}
    </div>
    {saved && <label className="flex flex-wrap items-center gap-3 text-sm">Lembrete na plataforma<select aria-label="Quando receber o lembrete" className="min-h-11 rounded-2xl border bg-card px-3" disabled={pending} value={reminder ?? "none"} onChange={e => { const minutes = e.target.value === "none" ? null : Number(e.target.value); startTransition(async () => { try { const result = await setEventReminder(eventId, minutes); notify(result.message, result.success ? "success" : "error"); if (result.success) setReminder(minutes); } catch { notify("Não foi possível configurar o lembrete.", "error"); } }); }}><option value="none">Sem lembrete</option><option value="60">1 hora antes</option><option value="1440">1 dia antes</option></select><span className="text-xs text-muted-foreground">Acompanhe os avisos ao acessar o site.</span></label>}
    {status === "authenticated" && !isOwner && eventStatus === "PUBLISHED" && <div className="pt-2"><button type="button" aria-expanded={reportOpen} onClick={() => setReportOpen((open) => !open)} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><Flag className="h-4 w-4" />Denunciar informações do evento</button>
      {reportOpen && <div className="mt-3 max-w-xl space-y-3 rounded-[18px] border bg-card p-4"><p className="text-sm text-muted-foreground">Sua denúncia será analisada pela equipe de moderação.</p><label htmlFor="report-reason" className="block text-sm font-medium">Motivo</label><select id="report-reason" value={reportReason} onChange={(event) => setReportReason(event.target.value)} className="min-h-11 w-full rounded-xl border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><option value="INCORRECT_INFORMATION">Informações incorretas</option><option value="INAPPROPRIATE_CONTENT">Conteúdo inadequado</option><option value="SPAM">Spam ou fraude</option><option value="OTHER">Outro motivo</option></select><label htmlFor="report-details" className="block text-sm font-medium">Descreva o problema</label><textarea id="report-details" value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={1000} rows={3} placeholder="Explique o que precisa ser verificado" className="w-full rounded-xl border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" /><button type="button" disabled={reportPending || reportDetails.trim().length < 5} onClick={() => void submitReport()} className={detail ? detailCta : `${button} bg-primary text-primary-foreground disabled:opacity-50`}>{reportPending ? "Enviando..." : "Enviar denúncia"}</button></div>}
    </div>}
    {/* Phones: at most 80px tall (plus the safe area), privacy notice on one 12px line with "Saiba mais", and a short "Ingresso ↗" label so the registered state stays on one row. From sm up unchanged. */}
    {showStickyBar && <div role="region" aria-label="Ação rápida do evento" className="fixed inset-x-0 bottom-0 z-30 border-t bg-background px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_hsl(var(--foreground)/0.08)] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pt-3 xl:hidden">
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <div className="min-w-0 flex-1">
          {activeRegistration && registrationOpen ? <RegistrationStatusBadge status={activeRegistration.status} /> : priceLabel ? <p className="truncate text-sm font-semibold">{priceLabel}</p> : null}
          {activeRegistration && registrationOpen ? <a href={ticketSale ? "#ticket-title" : "#registration-title"} className="mt-1 block text-xs font-medium text-brand underline-offset-4 hover:underline">{requestStatus ? "Ver meu pedido" : ticketSale ? "Ver meu ingresso" : "Ver minha inscrição"}</a> : registration && registration.capacity !== null ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{waitlistOnly ? "Vagas esgotadas · lista de espera aberta" : `${Math.max(registration.capacity - registration.confirmedCount, 0)} vagas restantes`}</p> : null}
        </div>
        {status === "authenticated" ? <button type="button" disabled={pending} aria-pressed={saved} onClick={toggleSave} aria-label={saved ? "Salvo na minha agenda" : "Salvar evento"} className={iconButton}><Bookmark aria-hidden="true" className={saved ? "h-4 w-4 fill-current" : "h-4 w-4"} /></button> : status === "unauthenticated" ? <Link href={loginHref} aria-label="Entrar para salvar" className={iconButton}><Bookmark aria-hidden="true" className="h-4 w-4" /></Link> : null}
        <button type="button" onClick={() => void share()} aria-label="Compartilhar evento" className={iconButton}><Share2 aria-hidden="true" className="h-4 w-4" /></button>
        {stickyAction}
      </div>
      {canRegister && !ticketSale && <p data-sticky-privacy className="mx-auto mt-0.5 max-w-xl text-xs leading-4 text-muted-foreground max-sm:truncate sm:mt-2 sm:text-[11px]"><span className="sm:hidden">{stickyPrivacyNotice} <Link href="/privacidade" className="font-medium text-brand underline underline-offset-2">Saiba mais</Link></span><span className="hidden sm:inline">{privacyNotice ?? <>{registrationPrivacyNotice}</>}</span></p>}
    </div>}
    {showFooter && footer && <EventFooterBar view={footer} eventId={eventId} ticketUrl={ticketUrl} loginHref={status === "authenticated" ? null : loginHref} joining={registrationPending} onJoin={() => void changeRegistration("POST")} onExternal={trackTicket} privacy={<>{stickyPrivacyNotice} <Link href="/privacidade" className="font-medium text-foreground underline underline-offset-2">Saiba mais</Link></>} />}
  </div>;
}
export function FollowPromoter({ promoterId, following, count }: { promoterId: string; following: boolean; count: number }) {
  const { status } = useSession();
  const [isFollowing, setFollowing] = useState(following);
  const [followers, setFollowers] = useState(count);
  const [pending, startTransition] = useTransition();
  return <div className="space-y-2"><p className="text-sm text-muted-foreground">{followers} seguidores</p>{status === "authenticated" ? <button type="button" disabled={pending} aria-pressed={isFollowing} className="min-h-11 rounded-full bg-cta px-5 text-sm font-semibold text-cta-foreground" onClick={() => startTransition(async () => { try { const result = await toggleFollow(promoterId); notify(result.message, result.success ? "success" : "error"); if (result.success && typeof result.following === "boolean") { setFollowers(value => value + (result.following === isFollowing ? 0 : result.following ? 1 : -1)); setFollowing(result.following); } } catch { notify("Não foi possível atualizar. Tente novamente.", "error"); } })}>{isFollowing ? "Seguindo · deixar de seguir" : "Seguir organizador"}</button> : <Link href="/login" className="text-brand underline">Entre para seguir este organizador</Link>}</div>;
}
