import type { Metadata } from "next";
import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { GrowthPanel } from "@/components/MyComponents/admin/GrowthPanel";
import { TestimonialsReview } from "@/components/MyComponents/admin/TestimonialsReview";

export const metadata: Metadata = { title: "Crescimento", robots: { index: false } };

export default function AdminGrowthPage() {
  return (
    <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <div className="mx-auto max-w-5xl space-y-10">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Link href="/admin" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">← Administração</Link>
            <p className="mt-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-brand"><TrendingUp className="size-4" aria-hidden="true" />Vendas</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Crescimento</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Quem visita a página para organizadores, quantos viram organizadores ativos e quanto entra em ingressos e destaques.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/para-organizadores" className="em-btn em-btn-outline min-h-11">Página de vendas</Link>
            <Link href="/apresentacao" className="em-btn em-btn-outline min-h-11">Apresentação</Link>
          </div>
        </header>
        <GrowthPanel />
        <TestimonialsReview />
      </div>
    </div>
  );
}
