import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getWeekendPage } from "@/lib/services/weekendPage";
import { eventsLabel, weekendCopy } from "@/lib/weekendPage";
import { cityItemList, cityPath, cityWeekendPath, homeFilterHref, jsonLd } from "@/lib/cityPageContent";
import { sharePageUrl } from "@/lib/shareText";
import { publicSiteUrl } from "@/lib/publicUrl";
import { EventCards } from "@/components/MyComponents/TableEventsClient";
import { FadeInView } from "@/components/animations/FadeInView";
import { ShareLinkButton } from "@/components/MyComponents/share/ShareLinkButton";
import { MarketingViewTracker } from "@/components/MyComponents/share/MarketingViewTracker";

// Same as the city pages: the root layout reads cookies, so this route renders per request (the weekend is computed
// from the current date every time); the city index behind it is cached for an hour.
export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

function siteBase(): URL | null {
  try { return publicSiteUrl(); } catch { return null; }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug } = await props.params;
  const page = await getWeekendPage(slug, new Date()).catch(() => null);
  if (!page) return { title: "Página não encontrada", robots: { index: false, follow: false } };
  const copy = weekendCopy(page.short, page.window.label, page.count);
  // No event this weekend: the page answers 200 with an honest message but stays out of search results.
  const robots = page.count > 0 ? undefined : { index: false, follow: true };
  const base = siteBase();
  if (!base) return { title: { absolute: copy.metaTitle }, description: copy.description, ...(robots ? { robots } : {}) };
  const canonical = new URL(cityWeekendPath(page.slug), base).href;
  return {
    metadataBase: base,
    title: { absolute: copy.metaTitle },
    description: copy.description,
    alternates: { canonical },
    // The image comes from ./opengraph-image.tsx (file convention); Twitter falls back to it.
    openGraph: { type: "website", url: canonical, title: copy.metaTitle, description: copy.description },
    twitter: { card: "summary_large_image", title: copy.metaTitle, description: copy.description },
    ...(robots ? { robots } : {}),
  };
}

const link = "inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";

export default async function WeekendPage(props: Props) {
  const { slug } = await props.params;
  const page = await getWeekendPage(slug, new Date());
  if (!page) notFound();
  const copy = weekendCopy(page.short, page.window.label, page.count);
  const city = cityPath(page.slug);
  const base = siteBase();
  const path = cityWeekendPath(page.slug);
  const share = base ? sharePageUrl(base.href, path) : `${path}?ref=share`;
  return <div className="w-full px-4 py-8 sm:px-6 lg:px-10">
    {page.count > 0 && <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ ...cityItemList({ name: page.name, events: page.events }, base), name: copy.title }) }} />
      <MarketingViewTracker metricKey="weekend_view" />
    </>}
    <div className="mx-auto max-w-6xl space-y-10">
      <Link href={city} className={link}>← Eventos em {page.short}</Link>
      <FadeInView><header className="space-y-4">
        <p className="em-eyebrow">Agenda do fim de semana</p>
        {/* Same words as copy.heading; the no-break space keeps "·" off the start of a line at 360 px. */}
        <h1 className="em-title break-words">{copy.title}{" · "}<span className="whitespace-nowrap">{page.window.label}</span></h1>
        {page.count > 0
          ? <>
            <p className="max-w-2xl text-lg font-semibold tabular-nums text-foreground">{copy.subtitle}</p>
            <ShareLinkButton url={share} text={copy.shareText} title={copy.title} metricKey="weekend_share" />
          </>
          : <p className="max-w-2xl text-muted-foreground">{copy.empty}. Novos eventos aparecem aqui assim que forem publicados.</p>}
      </header></FadeInView>
      {page.byDay.map(day => <section key={day.id} aria-labelledby={`weekend-${day.id}`} className="space-y-5">
        <h2 id={`weekend-${day.id}`} className="text-2xl font-semibold">{day.title} <span className="text-base font-medium tabular-nums text-muted-foreground">· {eventsLabel(day.events.length)}</span></h2>
        <EventCards events={day.events} />
      </section>)}
      <nav aria-label={`Mais eventos em ${page.short}`}><ul className="flex flex-wrap gap-x-6 gap-y-1">
        <li><Link href={city} className={link}>Ver todos os eventos de {page.short} →</Link></li>
        <li><Link href={homeFilterHref(page.name, { periodo: "fim-de-semana" })} className={link}>Abrir na busca com filtros →</Link></li>
      </ul></nav>
    </div>
  </div>;
}
