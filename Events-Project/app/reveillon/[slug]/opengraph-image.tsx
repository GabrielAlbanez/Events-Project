import { notFound } from "next/navigation";
import { listingOgImageResponse } from "@/lib/og/listingOgImage";
import { getReveillonPage } from "@/lib/services/reveillonPage";
import { REVEILLON_CITIES, isReveillonCitySlug, reveillonCopy } from "@/lib/reveillon";
import { shareDateLabel } from "@/lib/shareText";

// Share preview for /reveillon/[slug] (WhatsApp, Instagram, X). Same data and interval as the page.
export const alt = "Réveillon no EventMap";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 3600;

type Props = { params: { slug: string } };

export default async function ReveillonOpenGraphImage({ params }: Props): Promise<Response> {
  const { slug } = params;
  if (!isReveillonCitySlug(slug)) notFound();
  const cityName = REVEILLON_CITIES[slug].name;
  const fallback = `Réveillon em ${cityName} · EventMap`;
  const page = await getReveillonPage(slug).catch(() => null);
  if (!page) return listingOgImageResponse(null, fallback);
  const copy = reveillonCopy(page.cityName, page.count, new Date());
  return listingOgImageResponse({
    title: copy.title,
    subtitle: page.count > 0 ? copy.imageLine : "Festas da virada no EventMap",
    items: page.events.slice(0, 3).map(event => ({ name: event.nome, when: shareDateLabel(event.dataInicio, event.startTime) })),
  }, fallback);
}
