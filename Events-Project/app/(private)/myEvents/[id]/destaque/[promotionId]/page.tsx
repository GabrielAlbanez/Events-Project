import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, BarChart3, Clock3, Gift, Info, TrendingDown, TrendingUp } from "lucide-react";
import { getPromotionReport } from "@/app/(actions)/promotions/action";
import type { PromotionReport, PromotionResult } from "@/lib/services/promotions";
import { formatPromotionDate, promotionComparisonRange } from "@/lib/promotions";
import { Button } from "@/components/ui/button";
import { PrintReportButton, ReloadReportButton } from "@/components/MyComponents/promotions/PromotionReportActions";
import { changeTone, comparisonSentence, formatChange, numberFormat, promotionResultRows } from "@/components/MyComponents/promotions/promotionResultFormat";

export const metadata: Metadata = { title: "Relatório do destaque" };

const loadError = "Não foi possível carregar o relatório agora. Tente novamente em alguns minutos.";
const notStarted = "Este destaque ainda não começou. O relatório aparece no primeiro dia.";
const generatedAt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const cardClass = "rounded-[22px] border bg-card p-5 sm:p-6 shadow-[var(--em-shadow-card)] print:break-inside-avoid print:shadow-none";

async function loadReport(eventId: string, promotionId: string): Promise<PromotionResult<PromotionReport>> {
  try {
    return await getPromotionReport(eventId, promotionId);
  } catch {
    return { success: false, message: loadError };
  }
}

function Variation({ value }: { value: number | null }) {
  if (value == null) return <span className="text-xs font-medium text-muted-foreground">sem base<span className="sr-only"> (nada registrado no período anterior para comparar)</span></span>;
  const Icon = value > 0 ? TrendingUp : value < 0 ? TrendingDown : null;
  return (
    <span className={"inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums print:border print:bg-transparent " + changeTone(value)}>
      {Icon && <Icon className="hidden size-3.5 sm:inline" aria-hidden="true" />}{formatChange(value)}
      <span className="sr-only">{value > 0 ? " de aumento" : value < 0 ? " de queda" : " sem variação"}</span>
    </span>
  );
}

export default async function PromotionReportPage(props: { params: Promise<{ id: string; promotionId: string }> }) {
  const { id, promotionId } = await props.params;
  const report = await loadReport(id, promotionId);
  const panelHref = `/myEvents/${encodeURIComponent(id)}/destaque`;
  const now = new Date();

  return (
    <div className="em-page min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10 print:p-0" data-decor="none" data-print-report>
      <div className="mx-auto max-w-3xl space-y-6 print:max-w-none print:space-y-4">
        <header>
          <Link href={panelHref} className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden">← Destaque do evento</Link>
          <p className="em-eyebrow mt-2 flex items-center gap-2"><BarChart3 className="size-4" aria-hidden="true" />EventMap · Destaque patrocinado</p>
          <h1 className="em-title mt-3">Relatório do <span className="em-highlight">destaque<svg viewBox="0 0 240 24" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M4 19 C 70 9, 150 4, 236 7" /></svg></span></h1>
        </header>

        {!report.success ? (
          <div role={report.message === notStarted ? "status" : "alert"} className={"flex flex-col items-center gap-4 p-8 text-center " + cardClass}>
            <span className={"flex size-12 items-center justify-center rounded-2xl " + (report.message === notStarted ? "bg-primary/10 text-brand" : "bg-destructive/10 text-destructive")}>
              {report.message === notStarted ? <Clock3 className="size-6" aria-hidden="true" /> : <AlertCircle className="size-6" aria-hidden="true" />}
            </span>
            <p className="max-w-md text-sm leading-6">{report.message || loadError}</p>
            <Button asChild variant="outline" className="min-h-11"><Link href={panelHref}>Voltar para o destaque do evento</Link></Button>
          </div>
        ) : (
          <ReportBody report={report.data} now={now} />
        )}
      </div>
    </div>
  );
}

function ReportBody({ report, now }: { report: PromotionReport; now: Date }) {
  const { event, promotion, result, resultUnavailable } = report;
  const range = result ?? (promotion.startsAt && promotion.endsAt ? promotionComparisonRange({ startsAt: promotion.startsAt, endsAt: promotion.endsAt }, now) : null);
  const startsAt = result?.startsAt ?? promotion.startsAt;
  const endsAt = result?.endsAt ?? promotion.endsAt;
  const rows = result ? promotionResultRows(result) : [];

  return (
    <>
      <section aria-labelledby="report-summary-title" className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="report-summary-title" className="sr-only">Resumo do destaque</h2>
            <Link href={`/eventos/${encodeURIComponent(event.id)}`} className="break-words text-xl font-semibold hover:text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{event.nome}</Link>
          </div>
          {range && (
            <span className={"inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold print:border " + (range.running ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200" : "bg-muted text-muted-foreground")}>
              {range.running ? `Em andamento · dia ${range.daysElapsed} de ${range.totalDays}` : "Encerrado"}
            </span>
          )}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div className="min-w-0"><dt className="text-xs text-muted-foreground">Pedido</dt><dd className="mt-0.5 font-mono font-semibold tracking-wider">{promotion.code}</dd></div>
          <div className="min-w-0"><dt className="text-xs text-muted-foreground">Pacote</dt><dd className="mt-0.5 flex flex-wrap items-center gap-2 font-semibold">{promotion.days} {promotion.days === 1 ? "dia" : "dias"}{promotion.courtesy && <span className="inline-flex items-center gap-1 rounded-full bg-cta px-2 py-0.5 text-[11px] font-semibold text-cta-foreground print:border print:bg-transparent"><Gift className="size-3" aria-hidden="true" />Cortesia</span>}</dd></div>
          <div className="col-span-2 min-w-0 sm:col-span-1"><dt className="text-xs text-muted-foreground">Período</dt><dd className="mt-0.5 font-semibold">{startsAt && endsAt ? `${formatPromotionDate(startsAt)} a ${formatPromotionDate(endsAt)}` : "Não informado"}</dd></div>
        </dl>
      </section>

      <section aria-labelledby="report-metrics-title" className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="report-metrics-title" className="text-lg font-semibold">Durante o destaque × antes dele</h2>
          {!resultUnavailable && <PrintReportButton />}
        </div>

        {resultUnavailable ? (
          <div role="status" className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-300/50 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
            <p>Não foi possível carregar os números agora. Tente novamente em alguns minutos.</p>
            <ReloadReportButton />
          </div>
        ) : !result || !result.hasData ? (
          <div role="status" className="mt-4 rounded-xl border bg-background p-4 text-sm leading-6">
            <p className="font-semibold">Ainda não há dados suficientes para este relatório.</p>
            <p className="mt-1 text-muted-foreground">Nenhuma visualização, clique, inscrição ou check-in foi registrado durante o destaque nem nos dias anteriores a ele. Os números aparecem aqui conforme o público interage com o evento.</p>
          </div>
        ) : (
          <>
            <p id="report-metrics-range" className="mt-1 text-sm leading-6 text-muted-foreground">{comparisonSentence(result)}</p>
            <table aria-labelledby="report-metrics-title" aria-describedby="report-metrics-range" className="mt-4 w-full table-fixed border-collapse text-left">
              <colgroup><col className="w-[34%]" /><col className="w-[22%]" /><col className="w-[22%]" /><col className="w-[22%]" /></colgroup>
              <thead>
                <tr className="border-b align-bottom text-xs font-medium text-muted-foreground">
                  <th scope="col" className="py-2 pr-2 font-medium">Métrica</th>
                  <th scope="col" className="px-1 py-2 text-right font-medium">Durante o destaque</th>
                  <th scope="col" className="px-1 py-2 text-right font-medium">Antes (mesmo nº de dias)</th>
                  <th scope="col" className="py-2 pl-1 text-right font-medium">Variação</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row" className="break-words py-3 pr-2 text-sm font-medium">{row.label}</th>
                    <td className="px-1 py-3 text-right text-lg font-semibold tabular-nums sm:text-2xl">{numberFormat.format(row.during)}</td>
                    <td className="px-1 py-3 text-right text-lg font-semibold tabular-nums text-muted-foreground sm:text-2xl">{numberFormat.format(row.before)}</td>
                    <td className="py-3 pl-1 text-right"><Variation value={row.change} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="mt-4 space-y-2 text-xs leading-5 text-muted-foreground">
              <li className="flex items-start gap-2"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /><span>“Sem base” aparece quando nada foi registrado no período anterior: sem esse número não dá para calcular a variação.</span></li>
              <li className="flex items-start gap-2"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /><span>Check-ins costumam acontecer no dia do evento, por isso o período “antes” geralmente fica vazio para eles.</span></li>
            </ul>
          </>
        )}
      </section>

      <p className="text-xs text-muted-foreground">Números de {generatedAt.format(now)} (horário de Brasília). Relatório privado: visível apenas para o organizador do evento e a equipe do EventMap.</p>
    </>
  );
}
