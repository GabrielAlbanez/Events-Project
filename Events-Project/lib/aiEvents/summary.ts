import type { ImportReport } from "./service";

/** Explains a search that found pages but nothing new. Empty when there are results or nothing was found. */
export function emptySearchSummary(report: Pick<ImportReport, "items" | "stats">): string {
  const stats = report.stats;
  if (!stats?.found || report.items.length) return "";
  const parts: string[] = [];
  if (stats.known) parts.push(`${stats.known} já importada(s) ou descartada(s) antes`);
  if (stats.rejected) parts.push(`${stats.rejected} sem data, endereço ou dados confirmados`);
  if (stats.unread) parts.push(`${stats.unread} não abriram`);
  return `Nenhum evento novo em ${stats.found} página(s) encontrada(s)${parts.length ? ": " + parts.join(", ") : ""}`;
}
