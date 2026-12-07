import type { Metadata } from "next";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { CITY_PAGE_MIN_EVENTS, listCityIndex, type CityIndexItem } from "@/lib/services/cityPages";
import { cityPath } from "@/lib/cityPageContent";
import { FadeInView } from "@/components/animations/FadeInView";
import { publicSiteUrl } from "@/lib/publicUrl";

export const revalidate = 3600;

function canonicalUrl(): string | null {
  try { return new URL("/cidades", publicSiteUrl()).href; } catch { return null; }
}

export async function generateMetadata(): Promise<Metadata> {
  const title = "Eventos por cidade | EventMap";
  const description = "Agenda de eventos por cidade no EventMap: shows, festas, cursos e mais, com datas, locais e ingressos.";
  const canonical = canonicalUrl();
  return { title: { absolute: title }, description, ...(canonical ? { alternates: { canonical } } : {}) };
}

export default async function CityIndex() {
  let cities: CityIndexItem[] | null;
  try { cities = await listCityIndex(); } catch { cities = null; }
  return <div className="w-full px-4 py-8 sm:px-6 lg:px-10"><div className="mx-auto max-w-6xl space-y-8">
    <FadeInView><header className="space-y-3">
      <p className="em-eyebrow">Agenda por lugar</p>
      <h1 className="em-title">Eventos por cidade</h1>
      <p className="max-w-2xl text-muted-foreground">Cidades com pelo menos {CITY_PAGE_MIN_EVENTS} eventos futuros publicados, das que têm mais eventos para as que têm menos.</p>
    </header></FadeInView>
    {cities === null
      ? <p role="alert" className="rounded-2xl border border-dashed p-8 text-muted-foreground">Não foi possível carregar as cidades agora. Tente novamente em instantes ou <Link href="/EventsCreated" className="font-semibold text-brand underline-offset-4 hover:underline">veja a agenda completa</Link>.</p>
      : cities.length === 0
        ? <p className="rounded-2xl border border-dashed p-8 text-muted-foreground">Ainda não há cidades com eventos suficientes para uma página própria. <Link href="/EventsCreated" className="font-semibold text-brand underline-offset-4 hover:underline">Veja a agenda completa</Link>.</p>
        : <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cities.map(city => <li key={city.slug}><Link href={cityPath(city.slug)} className="flex min-h-14 items-center gap-3 rounded-[18px] border bg-card p-4 hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><MapPin aria-hidden="true" className="h-5 w-5 shrink-0 text-brand" /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{city.name}</span><span className="block text-sm text-muted-foreground"><span className="tabular-nums">{city.count}</span> {city.count === 1 ? "evento futuro" : "eventos futuros"}</span></span><span aria-hidden="true" className="text-brand">→</span></Link></li>)}
        </ul>}
  </div></div>;
}
