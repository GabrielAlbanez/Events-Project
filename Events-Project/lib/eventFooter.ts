// Fixed bar of the event page, state by state: what it says on the left and the single action on the right.
// Pure and synchronous, so every state is tested offline (scripts/verify-evento-detalhe.cjs).
import type { DrawerPurchaseState, DrawerRegistrationStatus } from "@/lib/eventDrawerCase";

export type FooterRegistration = {
  status: DrawerRegistrationStatus | null;
  requiresApproval: boolean;
  capacity: number | null;
  confirmedCount: number;
  salesPaused: boolean;
  /** EventMap sells this event, but the page was opened before the sale started: reloading shows the checkout. */
  sellsElsewhere: boolean;
};
export type FooterSale = { phase: "loading" | "error" } | { phase: "ready"; state: DrawerPurchaseState; /** Already with coupon and quantity. */ price: string };

export type FooterInput = {
  status?: string;
  /** The end time went by, whatever the stored status says. */
  past: boolean;
  /** The start time went by: the server refuses new registrations. */
  registrationClosed: boolean;
  isFree?: boolean;
  priceLabel?: string;
  /** Organizer link (http or https), opened in a new tab. */
  external: boolean;
  registration: { phase: "loading" | "error" } | { phase: "ready"; data: FooterRegistration };
  /** Null when EventMap does not sell this event's tickets. */
  sale: FooterSale | null;
};

export type FooterActionKind =
  | "ticket" // checkout or ticket block of this page (#ticket-title)
  | "registration" // registration block of this page (#registration-title)
  | "wallet" // /ingressos
  | "join" // free registration, request or waiting list; sign-in first for visitors
  | "external" // organizer site, new tab
  | "feedback"; // event community, where ratings live
export type FooterAction = { kind: FooterActionKind; label: string; style: "primary" | "outline"; qr?: boolean };
export type FooterView = {
  title: string;
  note: string | null;
  /** Confirmed presence or ticket: the title gets the check mark. */
  going: boolean;
  action: FooterAction | null;
  /** Second destination, as a small link on the left. */
  link: Omit<FooterAction, "style"> | null;
};

const primary = (kind: FooterActionKind, label: string, qr = false): FooterAction => ({ kind, label, style: "primary", ...(qr ? { qr } : {}) });
const outline = (kind: FooterActionKind, label: string): FooterAction => ({ kind, label, style: "outline" });
const isGoing = (status: DrawerRegistrationStatus | null | undefined) => status === "CONFIRMED" || status === "CHECKED_IN";

/** Null: no bar at all. "Garantir ingresso" only comes out when EventMap can sell the ticket right now. */
export function footerView(input: FooterInput): FooterView | null {
  const { sale } = input;
  const data = input.registration.phase === "ready" ? input.registration.data : null;
  const status = data?.status === "CANCELLED" ? null : data?.status ?? null;
  if (input.status === "CANCELLED") return null;
  if (input.status === "ENDED" || input.past) return input.past && isGoing(status) ? { title: "Evento encerrado", note: "Conte como foi", going: false, action: outline("feedback", "Avaliar"), link: null } : null;
  if (input.status !== undefined && input.status !== "PUBLISHED") return null;

  const price = sale?.phase === "ready" ? sale.price : input.isFree ? "Gratuito" : input.priceLabel ?? "Consulte os ingressos";
  const plain = (note: string | null, action: FooterAction | null = null): FooterView => ({ title: price, note, going: false, action, link: null });
  const going = (action: FooterAction, link: FooterView["link"] = null): FooterView => ({ title: status === "CHECKED_IN" ? "Entrada registrada" : "Você vai", note: status === "CHECKED_IN" ? "Bom evento!" : "Inscrição confirmada", going: true, action, link });
  const seats = data && data.capacity !== null ? data.capacity - data.confirmedCount : null;
  const full = seats !== null && seats <= 0;
  const seatsNote = seats === null ? null : full ? "Vagas esgotadas · lista de espera aberta" : `${seats} ${seats === 1 ? "vaga restante" : "vagas restantes"}`;
  const external = input.external ? primary("external", input.isFree ? "Ver acesso ↗" : "Comprar ingresso ↗") : null;

  if (sale) {
    if (isGoing(status) || (sale.phase === "ready" && sale.state === "owned")) return going(primary("ticket", "Ver meu ingresso", true));
    if (sale.phase === "ready" && sale.state === "pending") return plain("Pix aguardando pagamento", primary("ticket", "Concluir pagamento"));
    if (status === "PENDING") return { title: "Pedido enviado", note: "Aguardando aprovação", going: false, action: outline("ticket", "Ver meu pedido"), link: null };
    if (status === "REJECTED") return { title: "Pedido não aprovado", note: "Decisão da organização", going: false, action: outline("ticket", "Ver meu pedido"), link: null };
    if (status === "WAITLISTED") return { title: "Lista de espera", note: "Avisaremos se surgir vaga", going: false, action: outline("ticket", "Ver minha inscrição"), link: null };
    if (sale.phase !== "ready") return sale.phase === "loading" ? plain(null) : plain("Não foi possível consultar", outline("ticket", "Ver ingressos"));
    switch (sale.state) {
      case "sold_out": return plain("Ingressos esgotados");
      case "closed": return plain("Vendas encerradas");
      case "own_event": return null;
      case "unavailable": return plain("Venda indisponível agora");
      case "approval": return plain("A organização aprova cada pessoa", primary("ticket", "Pedir para participar"));
      case "login":
        if (data?.requiresApproval) return plain("A organização aprova cada pessoa", primary("ticket", "Pedir para participar"));
        return plain(null, primary("ticket", "Garantir ingresso"));
      default: return plain(status === "APPROVED" ? "Participação aprovada" : null, primary("ticket", "Garantir ingresso"));
    }
  }

  if (input.registration.phase === "loading") return plain(null);
  // The registration block explains the failure; the organizer link does not depend on it.
  if (!data) return external ? plain(null, external) : plain("Não foi possível consultar as vagas");
  if (data.sellsElsewhere) return null;
  // With paused sales the page has neither checkout nor registration block: a ticket already bought lives in /ingressos.
  if (data.salesPaused) return isGoing(status) ? going(primary("wallet", "Ver meu ingresso", true)) : plain("Vendas pausadas", external);
  if (status) {
    // External ticket: the EventMap registration does not replace it, so buying stays the main action, as before.
    const own: FooterView["link"] = { kind: "registration", label: status === "PENDING" || status === "REJECTED" || status === "APPROVED" ? "Ver meu pedido" : status === "CONFIRMED" ? "Ver minha inscrição" : "Ver detalhes" };
    if (isGoing(status)) return external ? going(external, own) : going(status === "CONFIRMED" ? primary("registration", "Ver meu ingresso", true) : outline("registration", "Ver minha inscrição"));
    const title = { PENDING: "Pedido enviado", APPROVED: "Participação aprovada", REJECTED: "Pedido não aprovado", WAITLISTED: "Lista de espera" }[status as "PENDING" | "APPROVED" | "REJECTED" | "WAITLISTED"];
    if (external) return { title, note: null, going: false, action: external, link: own };
    const note = { PENDING: "Aguardando aprovação", APPROVED: null, REJECTED: "Decisão da organização", WAITLISTED: "Avisaremos se surgir vaga" }[status as "PENDING" | "APPROVED" | "REJECTED" | "WAITLISTED"];
    return { title, note, going: false, action: outline("registration", status === "WAITLISTED" ? "Ver minha inscrição" : "Ver meu pedido"), link: null };
  }
  if (input.registrationClosed) return plain("Inscrições encerradas", external);
  const join = primary("join", data.requiresApproval ? "Pedir para participar" : full ? "Entrar na lista de espera" : "Confirmar presença");
  // Paid outside EventMap: joining stays the main action, as before, and the organizer link is one tap away.
  return external && !input.isFree ? { ...plain(null, join), link: { kind: "external", label: "Comprar no site oficial ↗" } } : plain(seatsNote, join);
}
