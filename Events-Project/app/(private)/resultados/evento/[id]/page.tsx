import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Info, Ticket } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { authPathWithReturn } from "@/lib/authReturn";
import { CONSENT_NOTE, getEventReportForViewer, postEventReportPath, type ReportMetric } from "@/lib/services/postEventReport";
import { PostEventReportActions, PostEventReportViewTracker } from "@/components/MyComponents/insights/PostEventReportActions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Relatório do evento", robots: { index: false, follow: false } };

const number = (value: number) => value.toLocaleString("pt-BR");

/** "2026-12-07" → "07/12/2026" without going through a Date (no timezone shift). */
function dayLabel(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

function whenLabel(dataInicio: string, dataFim: string): string {
  const start = dayLabel(dataInicio);
  const end = dayLabel(dataFim);
  if (!start) return "Data não informada";
  return end && end !== start ? `De ${start} a ${end}` : `Em ${start}`;
}

export default async function PostEventReportPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const result = await getEventReportForViewer(id, getAuthenticatedUser);
  if (!result.ok) {
    if (result.reason === "UNAUTHENTICATED") redirect(authPathWithReturn("/login", postEventReportPath(id)));
    notFound();
  }
  const { event, metrics, tickets, viewer } = result.data;
  const general = metrics.filter(metric => metric.key !== "ticketsSold");

  return (
    <div className="em-page w-full min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10" data-decor="ring">
      <PostEventReportViewTracker />
      <div className="mx-auto max-w-4xl space-y-7">
        <header className="min-w-0">
          <p className="em-eyebrow">Relatório do evento</p>
          <h1 className="em-title mt-3 break-words">Como foi {event.nome}</h1>
          <p className="em-subtitle mt-3">{whenLabel(event.dataInicio, event.dataFim)}. Números registrados desde a publicação, os mesmos de “Resultados” em todo o período.</p>
        </header>

        <aside aria-labelledby="report-disclosure-title" className="flex gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
          <div>
            <h2 id="report-disclosure-title" className="font-semibold">Como ler estes números</h2>
            <p className="text-muted-foreground"><strong className="font-medium text-foreground">Itens com *:</strong> {CONSENT_NOTE} Os outros números são completos. Cliques no ingresso não são vendas confirmadas.</p>
          </div>
        </aside>

        <section aria-label="Números do evento">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {general.map(metric => <MetricCard key={metric.key} metric={metric} />)}
          </dl>
        </section>

        {tickets && (
          <section aria-labelledby="tickets-title" className="flex flex-col gap-3 rounded-[22px] border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 shadow-[var(--em-shadow-card)]">
            <div className="flex items-start gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-brand"><Ticket className="h-5 w-5" aria-hidden="true" /></span>
              <div>
                <h2 id="tickets-title" className="text-sm text-muted-foreground">Ingressos vendidos pelo EventMap</h2>
                <p className="mt-1 text-3xl font-bold tabular-nums">{number(tickets.sold)}</p>
              </div>
            </div>
            {viewer.canSeePayments && <Link href="/myEvents/pagamentos" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline">Ver pagamentos →</Link>}
          </section>
        )}

        <section id="proxima-edicao" aria-labelledby="next-title" className="scroll-mt-24 rounded-[22px] border bg-card p-5 sm:p-6 shadow-[var(--em-shadow-card)]">
          <h2 id="next-title" className="text-xl font-semibold">Próxima edição</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {viewer.canDuplicate
              ? "Criamos uma cópia em rascunho com as mesmas informações e as datas em branco para você revisar e publicar."
              : "Só a conta dona do evento pode publicar a próxima edição."}
          </p>
          <div className="mt-4"><PostEventReportActions eventId={event.id} canDuplicate={viewer.canDuplicate} /></div>
        </section>
      </div>
    </div>
  );
}

function MetricCard({ metric }: { metric: ReportMetric }) {
  return (
    <div className="rounded-[22px] border bg-card p-5 shadow-[var(--em-shadow-card)]">
      <dt className="text-sm text-muted-foreground">{metric.label}{metric.consentBased && <span aria-label="conta só com o cookie de métricas">*</span>}</dt>
      <dd className="mt-1 text-3xl font-bold tabular-nums">{number(metric.value)}</dd>
    </div>
  );
}
