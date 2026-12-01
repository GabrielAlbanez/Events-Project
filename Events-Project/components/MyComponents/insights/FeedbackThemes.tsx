import { MessageSquareQuote } from "lucide-react";
import type { FeedbackTheme } from "@/lib/feedbackThemes";

/** Themes of the post-event comments, counted on our server. */
export function FeedbackThemes({ themes }: { themes: FeedbackTheme[] }) {
  const rows = themes.length ? themes : null;
  if (!rows) return null;
  return <section aria-labelledby="feedback-themes-title" className="rounded-[22px] border bg-card p-5 sm:p-6 shadow-[var(--em-shadow-card)]">
    <h2 id="feedback-themes-title" className="flex items-center gap-2 text-xl font-semibold"><MessageSquareQuote aria-hidden="true" className="h-5 w-5 text-brand" />O que o público comentou</h2>
    <p className="mt-1 text-sm text-muted-foreground">Assuntos citados em todas as avaliações: elogio em notas 4 e 5, crítica em notas 1 e 2. Calculado no EventMap, sem enviar os comentários para fora.</p>
    <ul className="mt-4 grid gap-3 sm:grid-cols-2">{rows.map(theme => <li key={theme.label} className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3 text-sm"><span className="min-w-0 break-words font-medium">{theme.label}</span><span className="flex shrink-0 gap-2 text-xs font-semibold tabular-nums">{theme.praised > 0 && <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-emerald-700 dark:text-emerald-300">{theme.praised} {theme.praised === 1 ? "elogio" : "elogios"}</span>}{theme.criticized > 0 && <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-destructive">{theme.criticized} {theme.criticized === 1 ? "crítica" : "críticas"}</span>}</span></li>)}</ul>
  </section>;
}
