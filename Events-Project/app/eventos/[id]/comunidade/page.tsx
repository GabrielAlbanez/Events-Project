import type { Metadata } from "next";
import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { publicSiteUrl } from "@/lib/publicUrl";
import CommunityEventHub from "@/components/MyComponents/CommunityEventHub";

export const dynamic = "force-dynamic";

/** Canonical to this page itself (no database read: an unknown id still answers 404 from the page). */
export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await props.params;
  if (!id || id.length > 100) return {};
  try {
    return { alternates: { canonical: new URL(`/eventos/${encodeURIComponent(id)}/comunidade`, publicSiteUrl()).href } };
  } catch {
    return {};
  }
}

/** Existence only: access rules (status, team) stay in the community API, which also serves unpublished events to the team. */
async function eventExists(id: string): Promise<boolean | null> {
  if (!id || id.length > 100) return false;
  try {
    return Boolean(await prisma.events.findUnique({ where: { id }, select: { id: true } }));
  } catch {
    // Database unavailable: let the hub render its own retry state instead of a false 404.
    return null;
  }
}

export default async function EventCommunityPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (await eventExists(params.id) === false) notFound();
  return <CommunityEventHub eventId={params.id} />;
}
