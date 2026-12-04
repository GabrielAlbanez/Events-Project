import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import "@/lib/ai/registerUsage";
import { eventSummaryWithAi } from "@/lib/ai/service";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** 5. Three-line summary of a published event. Cached in the database per version of the text. */
export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const summary = await eventSummaryWithAi(params.id, { db: prisma });
    return NextResponse.json({ summary }, { headers: { "Cache-Control": summary ? "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" : "no-store" } });
  } catch {
    console.warn("ai-summary", "status=error");
    return NextResponse.json({ summary: null }, { headers: { "Cache-Control": "no-store" } });
  }
}
