import type { Metadata } from "next";
import PromoteEventPanel from "@/components/MyComponents/promotions/PromoteEventPanel";
import type { FeaturedPreviewEvent } from "@/components/MyComponents/featured/FeaturedPreview";
import { getPublicEvent } from "@/lib/eventQueries";

export const metadata: Metadata = { title: "Destacar evento" };

/** Public card fields for the "Normal x Com destaque" preview. Optional: on any failure the panel shows the name only. */
async function previewCard(id: string): Promise<FeaturedPreviewEvent | null> {
  try {
    const event = await getPublicEvent(id);
    return event ? { nome: event.nome, banner: event.banner, category: event.category ?? null, dataInicio: event.dataInicio, startTime: event.startTime ?? null, timezone: event.timezone ?? null, endereco: event.endereco } : null;
  } catch {
    return null;
  }
}

export default async function PromoteEventPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <PromoteEventPanel eventId={params.id} preview={await previewCard(params.id)} />;
}
