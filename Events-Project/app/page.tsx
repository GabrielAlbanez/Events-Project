import type { Metadata } from "next";
import HomeDiscoveryClient from "@/components/MyComponents/home/HomeDiscoveryClient";
import { loadInitialEvents } from "@/lib/initialEvents";
import { publicSiteUrl } from "@/lib/publicUrl";
import { jsonLd } from "@/lib/cityPageContent";
import { homeStructuredData } from "@/lib/siteStructuredData";
import { homeReveillonSeason } from "@/lib/services/homeReveillon";

// The catalog changes in real time; never prerender it at build time.
export const dynamic = "force-dynamic";

function siteBase(): URL | undefined {
  try { return publicSiteUrl(); } catch { return undefined; }
}

export function generateMetadata(): Metadata {
  const base = siteBase();
  return base ? { metadataBase: base, alternates: { canonical: "/" } } : {};
}

export default async function Home() {
  const base = siteBase();
  // In parallel. The Réveillon season comes from an hour-long cache (memory when warm, at most 400 ms when cold);
  // null outside 15/12 to 01/01 or with 0 parties, and then the home is the regular one.
  const [initialEvents, reveillon] = await Promise.all([loadInitialEvents(), homeReveillonSeason()]);
  return (
    <>
      {base && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(homeStructuredData(base)) }} />}
      <HomeDiscoveryClient initialEvents={initialEvents} reveillon={reveillon} />
    </>
  );
}
