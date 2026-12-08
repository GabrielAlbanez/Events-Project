import type { Metadata } from "next";
import { loadInitialEvents } from "@/lib/initialEvents";
import { publicSiteUrl } from "@/lib/publicUrl";
import AgendaClient from "./AgendaClient";

// The catalog changes in real time; never prerender it at build time.
export const dynamic = "force-dynamic";

function siteBase(): URL | undefined {
  try { return publicSiteUrl(); } catch { return undefined; }
}

export function generateMetadata(): Metadata {
  const base = siteBase();
  return {
    title: "Agenda de eventos",
    description: "Veja os próximos eventos publicados no EventMap, com data, local e valor, e filtre por período e categoria.",
    ...(base ? { metadataBase: base, alternates: { canonical: "/EventsCreated" } } : {}),
  };
}

/** The first load already carries the published events in the HTML (same list as /api/AllEvents); the client keeps it live. */
export default async function EventsCreated() {
  return <AgendaClient initialEvents={await loadInitialEvents()} />;
}
