import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Gift, Sparkles, UserRound } from "lucide-react";
import { getCityPage } from "@/lib/services/cityPages";
import { cityShortName } from "@/lib/citySlug";
import { cityDescription, cityItemList, cityPath, cityTitle, cityWeekendPath, homeFilterHref, jsonLd } from "@/lib/cityPageContent";
import { EventCards } from "@/components/MyComponents/TableEventsClient";
import { FadeInView } from "@/components/animations/FadeInView";
import { publicSiteUrl } from "@/lib/publicUrl";
import { CityPromoStrip } from "@/components/MyComponents/city/CityPromoStrip";
import { countReveillonEvents } from "@/lib/services/reveillonPage";
import { isReveillonCitySlug, REVEILLON_DATE_TAG, reveillonPath } from "@/lib/reveillon";

// The root layout reads cookies, so this route renders per request; the city data itself is cached for an hour.
export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

function siteBase(): URL | null {
  try { return publicSiteUrl(); } catch { return null; }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug } = await props.params;
  const page = await getCityPage(slug).catch(() => null);
  if (!page) return { title: "Cidade não encontrada", robots: { index: false, follow: false } };
  const title = cityTitle(page.name);
  const description = cityDescription(page);
  const base = siteBase();
  if (!base) return { title: { absolute: title }, description };
  const canonical = new URL(cityPath(page.slug), base).href;
  return {
    metadataBase: base,
    title: { absolute: title },
    description,
    alternates: { canonical },
    // The image comes from ./opengraph-image.tsx (file convention); Twitter falls back to it.
    openGraph: { type: "website", url: canonical, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

const chip = "inline-flex min-h-11 items-center gap-1.5 rounded-full border bg-card px-4 text-sm font-semibold text-foreground/85 transition-colors hover:border-primary/40 hover:bg-primary/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none";

export default async function CityEvents(props: Props) {
  const { slug } = await props.params;
  const page = await getCityPage(slug);
  if (!page) notFound();
  const short = cityShortName(page.name);
  // Shortcut to the city's Réveillon page, only while it lists at least one party (same count as that page).
  const reveillonCount = isReveillonCitySlug(page.slug) ? await countReveillonEvents(page.slug) : 0;
  const chips = [
    { label: "Hoje", href: homeFilterHref(page.name, { periodo: "hoje" }), icon: CalendarDays },
    // The city's own weekend page (same rule as the home filter, with a fixed link to share).
    { label: "Este fim de semana", href: cityWeekendPath(page.slug), icon: Sparkles },
    { label: "Grátis", href: homeFilterHref(page.name, { gratis: true }), icon: Gift },
  ];
  return <div className="w-full px-4 py-8 sm:px-6 lg:px-10">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(cityItemList(page, siteBase())) }} />
    <div className="mx-auto max-w-6xl space-y-10">
      <Link href="/cidades" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">← Todas as cidades</Link>
      <FadeInView><header className="space-y-4">
        <p className="em-eyebrow">Agenda da cidade</p>
        <h1 className="em-title break-words">Eventos em {page.name}</h1>
        <p className="max-w-2xl text-muted-foreground"><strong className="font-semibold tabular-nums text-foreground">{page.count}</strong> {page.count === 1 ? "evento futuro publicado" : "eventos futuros publicados"} em {short}, do mais próximo ao mais distante.</p>
        <nav aria-label={`Buscar eventos de ${short}`}><ul className="flex flex-wrap gap-2">
          {chips.map(({ label, href, icon: Icon }) => <li key={label}><Link href={href} className={chip}><Icon aria-hidden="true" className="h-4 w-4 text-brand" />{label}</Link></li>)}
        </ul></nav>
        {reveillonCount > 0 && isReveillonCitySlug(page.slug) && <CityPromoStrip href={reveillonPath(page.slug)} label={`Réveillon em ${short}`} count={reveillonCount} unit={{ one: "festa", other: "festas" }} tag={REVEILLON_DATE_TAG} />}
      </header></FadeInView>
      <section aria-labelledby="city-events-title" className="space-y-5">
        <h2 id="city-events-title" className="text-2xl font-semibold">Próximos eventos</h2>
        <EventCards events={page.events} />
        {page.count > page.events.length && <p className="text-sm text-muted-foreground">Mostrando os {page.events.length} mais próximos. <Link href={homeFilterHref(page.name, {})} className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline">Ver todos na busca →</Link></p>}
      </section>
      {page.organizers.length > 0 && <section aria-labelledby="city-organizers-title" className="space-y-4">
        <h2 id="city-organizers-title" className="text-2xl font-semibold">Organizadores com eventos em {short}</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {page.organizers.map(organizer => <li key={organizer.id}><Link href={"/promotores/" + encodeURIComponent(organizer.id)} className="flex min-h-12 items-center gap-3 rounded-[18px] border bg-card p-3.5 hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10"><UserRound aria-hidden="true" className="h-5 w-5 text-brand" /></span><span className="min-w-0"><span className="block truncate font-semibold">{organizer.name || "Organizador"}</span><span className="block text-sm text-brand">Ver agenda →</span></span></Link></li>)}
        </ul>
      </section>}
    </div>
  </div>;
}
