import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AlertCircle, CheckCircle2, CircleOff } from "lucide-react";
import { getAuthenticatedAdminId } from "@/lib/adminAuth";
import { aiUsageReport } from "@/lib/ai/usage";
import prisma from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { Highlight } from "@/components/ui/highlight";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { StateCard } from "@/components/ui/state-card";
import type { AiUsageReport } from "@/types/ai";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Uso da IA" };

const number = (value: number) => value.toLocaleString("pt-BR");
const dayLabel = (day: string) => {
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(date);
};

const card = "rounded-[22px] border border-border bg-card p-4 shadow-[var(--em-shadow-card)] sm:p-6";
const scroller = "mt-4 overflow-x-auto rounded-2xl border border-border focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
const head = "px-3 py-3 text-right font-medium";
const cell = "px-3 py-3 text-right tabular-nums";

async function loadReport(): Promise<AiUsageReport | null> {
  try {
    return await aiUsageReport(prisma);
  } catch {
    console.warn("ai-usage-page", "status=error");
    return null;
  }
}

export default async function AiUsagePage() {
  // The middleware already blocks non-admins; the role is checked again before any data is loaded.
  if (!await getAuthenticatedAdminId()) redirect("/");
  const report = await loadReport();

  return <PageShell width="default" decor="none" innerClassName="space-y-6">
    <PageHeader size="sm" eyebrow="Administração" title={<>Uso da <Highlight>IA</Highlight></>} description="Chamadas feitas à IA, falhas e limites de cada recurso." />
    {!report
      ? <StateCard tone="error" icon={AlertCircle} title="Não foi possível carregar o uso da IA" description="O banco não respondeu ou a tabela de contagens ainda não existe (migração pendente)." action={<Button asChild variant="outline"><a href="/admin/uso-ia">Tentar novamente</a></Button>} />
      : <>
        <section aria-labelledby="ai-keys-title" className={card}>
          <h2 id="ai-keys-title" className="text-xl font-semibold">Chaves</h2>
          <p className="mt-1 text-sm text-muted-foreground">Mostra só se a chave está definida no servidor, não se o serviço está respondendo.</p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <ProviderKey name="Gemini" purpose="principal" configured={report.providers.gemini} />
            <ProviderKey name="Groq" purpose="reserva" configured={report.providers.groq} />
          </dl>
        </section>

        <section aria-labelledby="ai-days-title" className={card}>
          <h2 id="ai-days-title" className="text-xl font-semibold">Últimos 7 dias</h2>
          <p className="mt-1 text-sm text-muted-foreground">Dias contados em UTC (viram às 21h de Brasília). Reserva: chamadas respondidas pela Groq.</p>
          {report.days.every((day) => day.requests === 0) && <p className="mt-3 text-sm">Nenhuma chamada registrada nos últimos 7 dias.</p>}
          <div role="region" aria-labelledby="ai-days-title" tabIndex={0} className={scroller}>
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Chamadas à IA por dia, em UTC</caption>
              <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th scope="col" className="px-3 py-3 font-medium">Dia</th><th scope="col" className={head}>Chamadas</th><th scope="col" className={head}>Ok</th><th scope="col" className={head}>Falhas</th><th scope="col" className={head}>Reserva</th></tr></thead>
              <tbody>{[...report.days].reverse().map((day) => <tr key={day.day} className="border-t border-border"><th scope="row" className="whitespace-nowrap px-3 py-3 font-medium">{dayLabel(day.day)}</th><td className={cell}>{number(day.requests)}</td><td className={cell}>{number(day.ok)}</td><td className={cell}>{number(day.failed)}</td><td className={cell}>{number(day.backup)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="ai-features-title" className={card}>
          <h2 id="ai-features-title" className="text-xl font-semibold">Por recurso</h2>
          <p className="mt-1 text-sm text-muted-foreground">Falhas e reserva somam os 7 dias. O limite é diário e também vira em UTC.</p>
          <div role="region" aria-labelledby="ai-features-title" tabIndex={0} className={scroller}>
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">Uso da IA por recurso</caption>
              <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th scope="col" className="px-3 py-3 font-medium">Recurso</th><th scope="col" className={head}>Hoje</th><th scope="col" className={head}>7 dias</th><th scope="col" className={head}>Falhas</th><th scope="col" className={head}>Reserva</th><th scope="col" className={head}>Limite de hoje</th></tr></thead>
              <tbody>{report.features.map((feature) => <tr key={feature.id} className="border-t border-border">
                <th scope="row" className="px-3 py-3 font-medium">{feature.label}</th>
                <td className={cell}>{number(feature.today.requests)}</td>
                <td className={cell}>{number(feature.week.requests)}</td>
                <td className={cell}>{number(feature.week.failed)}</td>
                <td className={cell}>{number(feature.week.backup)}</td>
                <td className={cell}>{feature.limit ? <>{number(feature.limit.used)} de {number(feature.limit.max)}{feature.limit.used >= feature.limit.max && <span className="block text-xs font-semibold text-destructive">Limite atingido</span>}</> : <span className="text-muted-foreground">Sem limite próprio</span>}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </section>

        <p className="text-sm text-muted-foreground">Só contagens: nenhum texto, pessoa ou IP é guardado.</p>
      </>}
  </PageShell>;
}

function ProviderKey({ name, purpose, configured }: { name: string; purpose: string; configured: boolean }) {
  const Icon = configured ? CheckCircle2 : CircleOff;
  return <div className="rounded-[18px] border border-border bg-background/60 p-4">
    <dt className="text-sm text-muted-foreground">{name} ({purpose})</dt>
    <dd className="mt-1 flex items-center gap-2 font-semibold"><Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${configured ? "text-brand" : "text-muted-foreground"}`} />{configured ? "Chave configurada" : "Sem chave"}</dd>
  </div>;
}
