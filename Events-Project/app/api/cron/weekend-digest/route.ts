import { NextRequest, NextResponse } from "next/server";
import { processWeekendDigest } from "@/lib/services/weekendDigest";
import { verifyBearerSecret } from "@/lib/ticketSecurity";

export const dynamic = "force-dynamic";
// TODO(ops): confirm the Vercel plan duration limit; the digest works inside DIGEST_TIME_BUDGET_MS (40 s by default).
export const maxDuration = 60;

const noStore = { "Cache-Control": "no-store" };

/** Thursday 21:00 UTC (18:00 in Brasília). Vercel Cron calls it with `Authorization: Bearer $CRON_SECRET`. Counters only. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim()) return NextResponse.json({ error: "not_configured" }, { status: 503, headers: noStore });
  if (!verifyBearerSecret(request.headers.get("authorization"), secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  try {
    const report = await processWeekendDigest();
    return NextResponse.json(report, { headers: noStore });
  } catch {
    console.warn("weekend-digest-cron-failed");
    return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
  }
}
