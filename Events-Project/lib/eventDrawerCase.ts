// What the map drawer shows first: the price/status line and the footer buttons (spec "ficha do evento", table A-G).
// Pure and synchronous so every row of the table is tested offline with a fixed `now` (scripts/verify-ficha-evento.cjs).
import { eventInstant } from "@/lib/eventTime";

export type DrawerPurchaseState = "available" | "login" | "pending" | "owned" | "sold_out" | "closed" | "own_event" | "unavailable" | "approval";
/** Visitor's own registration status, as returned by /api/events/[id]/registration. */
export type DrawerRegistrationStatus = "CONFIRMED" | "WAITLISTED" | "CANCELLED" | "CHECKED_IN" | "PENDING" | "APPROVED" | "REJECTED";

export type DrawerRegistration = {
  capacity: number | null;
  confirmedCount: number;
  requiresApproval?: boolean;
  ticketSale?: boolean;
  ticketSalesPaused?: boolean;
  status: DrawerRegistrationStatus | null;
};

export type DrawerCaseInput = {
  status?: string | null;
  isPast: boolean;
  isFree?: boolean;
  /** Catalog price; the sale state's price wins when it is known. */
  priceCents?: number | null;
  /** `linkParaCompra` when it is an http(s) link. */
  externalUrl?: string | null;
  hasPage: boolean;
  viewer: "loading" | "owner" | "visitor";
  registration: { phase: "loading" } | { phase: "error" } | { phase: "ready"; data: DrawerRegistration };
  /** Only read when the registration says EventMap sells the tickets. */
  purchase: { phase: "idle" } | { phase: "loading" } | { phase: "error" } | { phase: "ready"; state: DrawerPurchaseState; priceCents: number };
};

export type DrawerActionKind =
  | "buy" // internal checkout on the event page (#ticket-title)
  | "pay" // Pix already started (#ticket-title)
  | "my_ticket" // (#ticket-title)
  | "request" // approval gate on the event page (#ticket-title)
  | "external" // linkParaCompra, new tab
  | "register" // scrolls to the participation block in the drawer
  | "page"
  | "close"
  | "loading";
export type DrawerAction = { kind: DrawerActionKind; label: string };
export type DrawerLineTone = "price" | "free" | "success" | "warning" | "muted" | "danger";
export type DrawerCase = {
  /** Row of the spec table, for tests and the PR. */
  id: string;
  line: string;
  tone: DrawerLineTone;
  primary: DrawerAction | null;
  secondary: DrawerAction | null;
  /** The footer already offers the ticket: the body's own buy link stays hidden (rule 15). */
  hideBodyTicket: boolean;
  /** Past or cancelled: no purchase, no registration and no route (rule 18). */
  inactive: boolean;
};

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const PAGE: DrawerAction = { kind: "page", label: "Ver página completa" };
const CLOSE: DrawerAction = { kind: "close", label: "Voltar ao mapa" };
const LOADING: DrawerAction = { kind: "loading", label: "Carregando…" };

/** "R$ 50,00"; a paid event without a price is never given one (rule 6). Coupons never change it (rule 5). */
export function drawerPriceLabel(priceCents: number | null | undefined): string | null {
  return typeof priceCents === "number" && Number.isFinite(priceCents) && priceCents > 0 ? currency.format(priceCents / 100) : null;
}

const withPage = (id: string, line: string, tone: DrawerLineTone, primary: DrawerAction, hideBodyTicket = false): DrawerCase => ({ id, line, tone, primary, secondary: PAGE, hideBodyTicket, inactive: false });
const pageOnly = (id: string, line: string, tone: DrawerLineTone, hideBodyTicket = false): DrawerCase => ({ id, line, tone, primary: PAGE, secondary: null, hideBodyTicket, inactive: false });
const joined = (price: string | null, status: string) => price ? `${price} · ${status}` : status;

const registrationLine: Partial<Record<DrawerRegistrationStatus, { line: string; tone: DrawerLineTone }>> = {
  CONFIRMED: { line: "Presença confirmada", tone: "success" },
  CHECKED_IN: { line: "Entrada registrada", tone: "success" },
  WAITLISTED: { line: "Você está na lista de espera", tone: "warning" },
  PENDING: { line: "Pedido enviado", tone: "warning" },
  APPROVED: { line: "Participação aprovada", tone: "success" },
  REJECTED: { line: "Participação não aprovada", tone: "muted" },
};

export function drawerCase(input: DrawerCaseInput): DrawerCase {
  const known = input.purchase.phase === "ready" ? input.purchase.priceCents : input.priceCents;
  const price = drawerPriceLabel(known);
  const priceLine = price ?? "Valor não informado";
  const paidTone: DrawerLineTone = price ? "price" : "muted";
  const page = input.hasPage;
  // Without an event page there is nothing to open nor a registration to read: only the external link, if any.
  if (input.status === "CANCELLED") return { id: "G", line: "Evento cancelado", tone: "danger", primary: CLOSE, secondary: page ? PAGE : null, hideBodyTicket: true, inactive: true };
  if (input.status === "ENDED" || input.isPast) return { id: "E", line: "Este evento já aconteceu", tone: "muted", primary: CLOSE, secondary: page ? PAGE : null, hideBodyTicket: true, inactive: true };
  const freeLine = input.isFree ? "Entrada gratuita" : priceLine;
  const freeTone: DrawerLineTone = input.isFree ? "free" : paidTone;
  if (!page) {
    const external: DrawerAction | null = input.externalUrl && !input.isFree ? { kind: "external", label: "Comprar ingresso ↗" } : null;
    return { id: external ? "D" : "D1", line: freeLine, tone: freeTone, primary: external, secondary: null, hideBodyTicket: Boolean(external), inactive: false };
  }
  if (input.viewer === "owner") return pageOnly("owner", freeLine, freeTone);
  if (input.viewer === "loading" || input.registration.phase === "loading") return withPage("loading", freeLine, freeTone, LOADING, true);
  // Rule 14/15: a failed read leaves only "Ver página completa"; the body must not keep its own buy link either.
  if (input.registration.phase === "error") return pageOnly("error", freeLine, freeTone, true);
  const registration = input.registration.data;
  if (registration.ticketSalesPaused && !registration.ticketSale) return pageOnly("D2", joined(price, "Vendas pausadas"), paidTone);
  if (registration.ticketSale) {
    if (input.purchase.phase === "idle" || input.purchase.phase === "loading") return withPage("loading", priceLine, paidTone, LOADING, true);
    if (input.purchase.phase === "error") return pageOnly("error", priceLine, paidTone, true);
    switch (input.purchase.state) {
      case "available":
      case "login": return withPage("A", priceLine, paidTone, { kind: "buy", label: "Comprar ingresso" }, true);
      case "pending": return withPage("A1", priceLine, paidTone, { kind: "pay", label: "Concluir pagamento" }, true);
      case "owned": return withPage("A2", "Ingresso garantido", "success", { kind: "my_ticket", label: "Ver meu ingresso" }, true);
      case "approval":
        if (registration.status === "REJECTED") return pageOnly("A3", "Participação não aprovada", "muted", true);
        return withPage("A3", priceLine, paidTone, { kind: "request", label: registration.status === "PENDING" || registration.status === "APPROVED" ? "Ver meu pedido" : "Pedir para participar" }, true);
      case "sold_out": return pageOnly("C", joined(price, "Esgotado"), paidTone, true);
      case "closed": return pageOnly("F", joined(price, "Vendas encerradas"), paidTone, true);
      case "own_event": return pageOnly("owner", priceLine, paidTone, true);
      // Payments not configured: nothing to buy here, the page explains it.
      case "unavailable": return pageOnly("D1", priceLine, paidTone, true);
    }
  }
  if (input.isFree) {
    const current = registration.status ? registrationLine[registration.status] : undefined;
    if (current) return pageOnly("B2", current.line, current.tone);
    const full = registration.capacity !== null && registration.confirmedCount >= registration.capacity;
    const label = registration.requiresApproval ? "Pedir para participar" : full ? "Entrar na lista de espera" : "Confirmar presença";
    return withPage(full ? "B1" : "B", full ? "Vagas esgotadas" : "Entrada gratuita", full ? "warning" : "free", { kind: "register", label });
  }
  if (input.externalUrl) return withPage("D", priceLine, paidTone, { kind: "external", label: "Comprar ingresso ↗" }, true);
  return pageOnly("D1", priceLine, paidTone);
}

function nextDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

/**
 * Rule 17: the event is over when its end, in the event's own timezone, is before `now`. Without `endTime` it ends at
 * 23:59 of its last day; a one-day event whose `endTime` is earlier than `startTime` ends the next day.
 */
export function eventIsPast(event: { dataInicio: string; dataFim?: string | null; startTime?: string | null; endTime?: string | null; timezone?: string | null }, now: Date): boolean {
  // Stored as "YYYY-MM-DD"; an older ISO value keeps only its calendar day. Unknown dates never count as past.
  const day = (value: string | null | undefined) => /^\d{4}-\d{2}-\d{2}/.test(value ?? "") ? (value as string).slice(0, 10) : "";
  const start = day(event.dataInicio);
  const last = day(event.dataFim) || start;
  if (!last) return false;
  const endTime = event.endTime || null;
  const overnight = Boolean(endTime && event.startTime && last === start && endTime < event.startTime);
  const end = eventInstant(overnight ? nextDay(last) : last, endTime ?? "23:59", event.timezone || undefined);
  return end !== null && end.getTime() < now.getTime();
}
