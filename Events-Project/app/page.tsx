import type { Metadata } from "next";
import HomeDiscoveryClient from "@/components/MyComponents/home/HomeDiscoveryClient";
import { loadInitialEvents } from "@/lib/initialEvents";
import { publicSiteUrl } from "@/lib/publicUrl";
import { jsonLd } from "@/lib/cityPageContent";
import { homeStructuredData } from "@/lib/siteStructuredData";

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
  const initialEvents = await loadInitialEvents();
  return (
    <>
      {base && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(homeStructuredData(base)) }} />}
      <HomeDiscoveryClient initialEvents={initialEvents} />
    </>
  );
}
