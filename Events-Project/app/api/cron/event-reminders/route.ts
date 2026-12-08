import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { processSearchAlerts } from "@/lib/ai/searchAlerts";
import { processDueEventReminders } from "@/lib/services/eventReminders";
import { processPostEventReports } from "@/lib/services/postEventReport";
import { verifyBearerSecret } from "@/lib/ticketSecurity";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const noStore = { "Cache-Control": "no-store" };

/** Vercel Cron calls it with `Authorization: Bearer $CRON_SECRET`. The response carries only counters. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim()) return NextResponse.json({ error: "not_configured" }, { status: 503, headers: noStore });
  if (!verifyBearerSecret(request.headers.get("authorization"), secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const reminders = await processDueEventReminders().then((result) => ({ ok: true as const, result }), () => ({ ok: false as const }));
  // The alerts never hide or break the reminders.
  const alerts = reminders.ok ? await processSearchAlerts(prisma).catch(() => { console.warn("search-alerts", "status=error"); return null; }) : null;
  // The post-event reports run even when the reminders fail, so a bad day there never skips a report.
  // Notice always, e-mail only when SMTP is configured.
  const postEventReports = await processPostEventReports().catch(() => { console.warn("post-event-report", "status=error"); return null; });
  if (!reminders.ok) {
    console.warn("event-reminders-cron-failed");
    return NextResponse.json({ error: "failed", postEventReports }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ ...reminders.result, alerts, postEventReports }, { headers: noStore });
}
