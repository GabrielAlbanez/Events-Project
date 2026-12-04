export interface TicketPrice { cents: number; /** True when the page lists more than one price and this is the lowest. */ lowest: boolean }

const MONEY = /R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?(?!\d|[.,]\d)/g;
/** Words that must introduce the value. Dishes, parking, products and consumption never qualify. */
const TICKET = /(?:\bingressos?\b|\binscri(?:ção|ções|cao|coes)\b|\binvestimento\b|\d\s?[ºo°]\s*lote\b|\b(?:primeiro|segundo|terceiro|quarto) lote\b|\blote (?:\d|promocional|único)\b)[^.!?;$]{0,40}$/i;
/** "Entrada" may also be a starter on a menu, so only a direct value counts. */
const ADMISSION = /\bentradas?\b(?:\s|[:–-]|individual|inteira|antecipada|a partir de)*$/i;
/** Between the label and the value: the price is for something else, or the ticket only includes it. */
const NOT_TICKET = /inclu|consuma|estacionamento|taxa|desconto|parcel|crédito|bônus|brinde|prêmio|até|além|\bkit|camiseta|caneca|porta|grát|grat|free|criança|\bmeia\b|estudante|idoso|casal|dupla|grupo|mesa/i;
/** Right after the value: half price, group price or something other than one admission. */
const AFTER_NOT_FULL = /^\s*(?:\(|[-–:])?\s*(?:(?:d[ae]|para|por|em|valor)\s+)*(?:meia|estudante|criança|idoso|casal|dupla|grupo|mesa|consuma|bônus|crédito|desconto|off\b|taxa\b)/i;
/** "R$ 60 (inteira) e R$ 40 (antecipado)": what may separate two values of the same ticket list. */
const LIST_LINK = /^[^$.!?;]{0,30}(?:\be\b|\bou\b|,|\/|\|)[^$.!?;]{0,20}$/i;
const MAX_CENTS = 100_000_000;

/** Full ticket price stated in the organizer's text, or null when no value is clearly a ticket. Several values: the lowest. */
export function ticketPrice(description: string): TicketPrice | null {
  const prices = new Set<number>();
  let listEnd: number | null = null;
  for (const match of Array.from(description.matchAll(MONEY))) {
    const start = match.index ?? 0, end = start + match[0].length;
    const before = description.slice(Math.max(0, start - 80), start);
    const label = (TICKET.exec(before) ?? ADMISSION.exec(before))?.[0];
    const between = listEnd === null ? "" : description.slice(listEnd, start);
    const listed = label === undefined && LIST_LINK.test(between);
    listEnd = null;
    if (label === undefined ? !listed || NOT_TICKET.test(between) : NOT_TICKET.test(label)) continue;
    if (AFTER_NOT_FULL.test(description.slice(end, end + 40))) continue;
    listEnd = end;
    const cents = Number(match[1].replace(/\./g, "")) * 100 + Number(match[2] ?? 0);
    if (cents > 0 && cents <= MAX_CENTS) prices.add(cents);
  }
  return prices.size ? { cents: Math.min(...Array.from(prices)), lowest: prices.size > 1 } : null;
}
