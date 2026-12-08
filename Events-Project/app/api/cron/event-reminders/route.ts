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
  try {
    const reminders = await processDueEventReminders();
    // The alerts never hide or break the reminders.
    const alerts = await processSearchAlerts(prisma).catch(() => { console.warn("search-alerts", "status=error"); return null; });
    // Same rule for the post-event reports: notice always, e-mail only when SMTP is configured.
    const postEventReports = await processPostEventReports().catch(() => { console.warn("post-event-report", "status=error"); return null; });
    return NextResponse.json({ ...reminders, alerts, postEventReports }, { headers: noStore });
  } catch {
    console.warn("event-reminders-cron-failed");
    return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
  }
}
