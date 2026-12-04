import { NextRequest, NextResponse } from "next/server";
import { isAllowedRequestOrigin } from "@/lib/publicUrl";
import prisma from "@/lib/prisma";
import { METRIC_CONSENT_COOKIE } from "@/lib/metricConsent";
import { MARKETING_METRIC_KEYS, MARKETING_THROTTLE_MS, isMarketingMetricKey } from "@/lib/growth/marketing";

const headers = { "Cache-Control": "no-store" };

// Aggregate daily counters for the sales pages, with the same consent and throttle rules as event views.
export async function POST(request: NextRequest) {
  try {
    if (!isAllowedRequestOrigin(request)) return NextResponse.json({ success: false }, { status: 403, headers });
    if (request.cookies.get(METRIC_CONSENT_COOKIE)?.value !== "yes") return NextResponse.json({ success: true, measured: false }, { headers });
    const body: unknown = await request.json().catch(() => null);
    const key = body && typeof body === "object" && "key" in body ? body.key : null;
    if (!isMarketingMetricKey(key)) return NextResponse.json({ success: false }, { status: 400, headers });
    // The prefix matches /api/privacy/metrics, which clears these cookies when consent is withdrawn.
    const cookieName = `eventmap_metric_mk${MARKETING_METRIC_KEYS.indexOf(key)}`;
    const last = Number(request.cookies.get(cookieName)?.value);
    const now = Date.now();
    const response = NextResponse.json({ success: true }, { headers });
    if (Number.isFinite(last) && now - last < MARKETING_THROTTLE_MS[key]) return response;
    const day = new Date(now).toISOString().slice(0, 10);
    await prisma.marketingMetric.upsert({ where: { day_key: { day, key } }, create: { day, key, count: 1 }, update: { count: { increment: 1 } } });
    response.cookies.set(cookieName, String(now), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: Math.ceil(MARKETING_THROTTLE_MS[key] / 1000) });
    return response;
  } catch {
    return NextResponse.json({ success: false }, { status: 500, headers });
  }
}
