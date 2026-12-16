import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getReveillonPage } from "@/lib/services/reveillonPage";
import { reveillonCopy, reveillonPath } from "@/lib/reveillon";
import { cityItemList, cityPath, jsonLd } from "@/lib/cityPageContent";
import { sharePageUrl } from "@/lib/shareText";
import { publicSiteUrl } from "@/lib/publicUrl";
import { EventCards } from "@/components/MyComponents/TableEventsClient";
import { FadeInView } from "@/components/animations/FadeInView";
import { ShareLinkButton } from "@/components/MyComponents/share/ShareLinkButton";
import { MarketingViewTracker } from "@/components/MyComponents/share/MarketingViewTracker";

// Same as the city pages: the root layout reads cookies (dynamic route); the city index behind it is cached for an hour.
export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

function siteBase(): URL | null {
  try { return publicSiteUrl(); } catch { return null; }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug } = await props.params;
  const page = await getReveillonPage(slug).catch(() => null);
  if (!page) return { title: "Página não encontrada", robots: { index: false, follow: false } };
  const copy = reveillonCopy(page.cityName, page.count, new Date());
  // No party yet: the page answers 200 with an honest message but stays out of search results.
  const robots = page.count > 0 ? undefined : { index: false, follow: true };
  const base = siteBase();
  if (!base) return { title: { absolute: copy.metaTitle }, description: copy.description, ...(robots ? { robots } : {}) };
  const canonical = new URL(reveillonPath(page.slug), base).href;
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

const backLink = "inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";

export default async function ReveillonPage(props: Props) {
  const { slug } = await props.params;
  const page = await getReveillonPage(slug);
  if (!page) notFound();
  const copy = reveillonCopy(page.cityName, page.count, new Date());
  const city = cityPath(page.slug);
  const base = siteBase();
  const path = reveillonPath(page.slug);
  const share = base ? sharePageUrl(base.href, path) : `${path}?ref=share`;
  const allEvents = <Link href={city} className={backLink}>Ver todos os eventos de {page.cityName} →</Link>;
  return <div className="w-full px-4 py-8 sm:px-6 lg:px-10">
    {page.count > 0 && <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ ...cityItemList({ name: page.cityName, events: page.events }, base), name: copy.title }) }} />
      <MarketingViewTracker metricKey="reveillon_view" />
    </>}
    <div className="mx-auto max-w-6xl space-y-10">
      <Link href={city} className={backLink}>← Eventos em {page.cityName}</Link>
      <FadeInView><header className="space-y-4">
        <p className="em-eyebrow">Virada de {copy.label}</p>
        <h1 className="em-title break-words">{copy.title}</h1>
        {page.count > 0
          ? <>
            <p className="max-w-2xl text-lg font-semibold tabular-nums text-foreground">{copy.subtitle}</p>
            <ShareLinkButton url={share} text={copy.shareText} title={copy.title} metricKey="reveillon_share" />
          </>
          : <p className="max-w-2xl text-muted-foreground">{copy.empty}. Novas festas aparecem aqui assim que forem publicadas.</p>}
      </header></FadeInView>
      {page.count > 0 && <section aria-labelledby="reveillon-events-title" className="space-y-5">
        <h2 id="reveillon-events-title" className="text-2xl font-semibold">Festas de Réveillon</h2>
        <EventCards events={page.events} />
      </section>}
      <p>{allEvents}</p>
    </div>
  </div>;
}
