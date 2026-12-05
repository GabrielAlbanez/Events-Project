import type { PromotionMetricTotals, PromotionResultSummary } from "@/lib/promotions";

/** Shared by the highlight result card (client) and the printable report (server): no hooks, no browser APIs. */
export const numberFormat = new Intl.NumberFormat("pt-BR");

/** EventMetric day keys are already calendar days (YYYY-MM-DD): format them without timezone conversion. */
export const formatDayKey = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

export const PROMOTION_RESULT_METRICS: readonly { key: keyof PromotionMetricTotals; label: string }[] = [
  { key: "views", label: "Visualizações" },
  { key: "ticketClicks", label: "Cliques no ingresso" },
  { key: "registrations", label: "Inscrições" },
  { key: "waitlist", label: "Lista de espera" },
  { key: "checkIns", label: "Check-ins" },
];

export type PromotionResultRow = { key: keyof PromotionMetricTotals; label: string; during: number; before: number; change: number | null };

export function promotionResultRows(result: PromotionResultSummary): PromotionResultRow[] {
  return PROMOTION_RESULT_METRICS.map(({ key, label }) => ({ key, label, during: result.during[key], before: result.before[key], change: result.change[key] }));
}

/** "+12%", "−8%" (true minus sign) or "0%". Null (no baseline) is handled by each caller with its own wording. */
export function formatChange(value: number): string {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${numberFormat.format(Math.abs(value))}%`;
}

export function changeTone(value: number): string {
  return value > 0 ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200" : value < 0 ? "bg-destructive/10 text-red-700 dark:text-red-300" : "bg-muted text-muted-foreground";
}

/** One sentence naming the compared day ranges. */
export function comparisonSentence(result: PromotionResultSummary): string {
  const days = result.comparedDays === 1 ? "dia imediatamente anterior" : "dias imediatamente anteriores";
  return `${result.running ? "Destaque em andamento: comparamos os dias até hoje" : "Comparamos os dias do destaque"} (${formatDayKey(result.during.from)} a ${formatDayKey(result.during.to)}) com os ${result.comparedDays} ${days} (${formatDayKey(result.before.from)} a ${formatDayKey(result.before.to)}).`;
}
