import type { Metadata } from "next";
import { PitchDeck } from "@/components/MyComponents/sales/PitchDeck";
import { visiblePublicStats } from "@/components/MyComponents/sales/salesData";
import { getPublicStats } from "@/lib/services/publicStats";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Apresentação",
  description: "Apresentação do EventMap para parceiros e investidores: problema, solução, modelo de receita e números reais da plataforma.",
  robots: { index: false, follow: false },
};

export default async function PitchPage() {
  // Live totals with the same hiding rules as the sales page: none without data, none below PUBLIC_STAT_MIN.
  const stats = visiblePublicStats(await getPublicStats());
  return <PitchDeck stats={stats} />;
}
