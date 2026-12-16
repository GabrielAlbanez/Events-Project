import { notFound } from "next/navigation";
import { listingOgImageResponse } from "@/lib/og/listingOgImage";
import { getCityPage } from "@/lib/services/cityPages";
import { isCitySlug } from "@/lib/citySlug";
import { cityOgProps } from "@/lib/cityOgContent";

// Share preview for /cidades/[slug] (WhatsApp, Instagram, X). Same data and interval as the page.
export const alt = "Agenda da cidade no EventMap";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 3600;

type Props = { params: { slug: string } };

export default async function CityOpenGraphImage({ params }: Props): Promise<Response> {
  const { slug } = params;
  if (!isCitySlug(slug)) notFound();
  // A database failure still answers with a valid image (brand + city name); only a city without a page is a 404.
  const lookup = await getCityPage(slug).then(page => ({ ok: true as const, page }), () => ({ ok: false as const }));
  if (lookup.ok && !lookup.page) notFound();
  const { data, fallback } = cityOgProps(lookup.ok ? lookup.page : null, slug);
  return listingOgImageResponse(data, fallback);
}
