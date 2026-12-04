/** Suspicious changes to an event that is already public. Pure: the notice to admins is sent by the caller. */
export interface PublicEventFields {
  descricao: string; linkParaCompra: string; isFree: boolean; priceCents: number; endereco: string; dataInicio: string;
}
export interface ChangeContext { now: Date; interested: number }

const DAY = 86_400_000;
const PRICE_JUMP = 1.5;
const host = (value: string) => { try { return new URL(value).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const CONTACTS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "pagamento por Pix", pattern: /\bpix\b/gi },
  { label: "WhatsApp", pattern: /wa\.me\/\S*|whats ?app|\bzap\b/gi },
  { label: "link externo", pattern: /https?:\/\/[^\s)]+|\bwww\.[^\s)]+/gi },
  { label: "telefone", pattern: /(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/g },
];

export function suspiciousChanges(previous: PublicEventFields, next: PublicEventFields, context: ChangeContext): string[] {
  const reasons: string[] = [];
  const before = host(previous.linkParaCompra), after = host(next.linkParaCompra);
  if (after && before && before !== after) reasons.push("o link de ingressos mudou de site");
  const oldPrice = previous.isFree ? 0 : previous.priceCents, newPrice = next.isFree ? 0 : next.priceCents;
  if (previous.isFree && newPrice > 0) reasons.push("o evento era gratuito e passou a ser pago");
  else if (oldPrice > 0 && newPrice >= oldPrice * PRICE_JUMP) reasons.push("o preço subiu 50% ou mais");
  const start = Date.parse(previous.dataInicio.slice(0, 10) + "T12:00:00Z");
  const soon = Number.isFinite(start) && start - context.now.getTime() <= 7 * DAY && start >= context.now.getTime() - DAY;
  if (soon && context.interested > 0 && previous.endereco.trim() !== next.endereco.trim()) reasons.push("o local mudou a menos de 7 dias, com pessoas inscritas");
  for (const { label, pattern } of CONTACTS) {
    const old = new Set((previous.descricao.match(pattern) ?? []).map(item => item.toLowerCase()));
    if ((next.descricao.match(pattern) ?? []).some(item => !old.has(item.toLowerCase()))) reasons.push("a descrição ganhou " + label);
  }
  return reasons;
}
