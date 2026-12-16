import { notFound } from "next/navigation";
import { listingOgImageResponse } from "@/lib/og/listingOgImage";
import { getWeekendPage } from "@/lib/services/weekendPage";
import { isCitySlug, cityShortName } from "@/lib/citySlug";
import { cityNameFromSlug } from "@/lib/cityOgContent";
import { weekendCopy } from "@/lib/weekendPage";
import { shareDateLabel } from "@/lib/shareText";

// Share preview for /cidades/[slug]/fim-de-semana (WhatsApp, Instagram, X). Same data and interval as the page.
export const alt = "Fim de semana no EventMap";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 3600;

type Props = { params: { slug: string } };

export default async function WeekendOpenGraphImage({ params }: Props): Promise<Response> {
  const { slug } = params;
  if (!isCitySlug(slug)) notFound();
  const lookup = await getWeekendPage(slug, new Date()).then(page => ({ ok: true as const, page }), () => ({ ok: false as const }));
  if (lookup.ok && !lookup.page) notFound();
  // Lookup failed: title and brand only, never a 500.
  if (!lookup.ok || !lookup.page) return listingOgImageResponse(null, `Fim de semana em ${cityShortName(cityNameFromSlug(slug))}`);
  const page = lookup.page;
  const copy = weekendCopy(page.short, page.window.label, page.count);
  return listingOgImageResponse({
    title: copy.title,
    subtitle: copy.imageLine,
    items: page.events.slice(0, 3).map(event => ({ name: event.nome, when: shareDateLabel(event.dataInicio, event.startTime) })),
  }, copy.title);
}
