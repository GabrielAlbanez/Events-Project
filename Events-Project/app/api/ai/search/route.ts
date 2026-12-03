import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import "@/lib/ai/registerUsage";
import { isAllowedRequestOrigin } from "@/lib/publicUrl";
import { requestClientKey } from "@/lib/rateLimit";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { CommunityError } from "@/lib/community/common";
import { readCommunityBody } from "@/lib/community/http";
import { AI_BUSY, searchWithAi } from "@/lib/ai/service";
import { loadSearchOptions } from "@/lib/ai/searchOptions";

export const dynamic = "force-dynamic";

/**
 * Per-server-instance burst limit, checked before any database access: most searches are answered without AI,
 * so the AI quota alone does not stop a flood. Skipped when no client IP is known (shared "global" key).
 */
const BURST_LIMIT = 30;
const BURST_WINDOW_MS = 60_000;
const recent = new Map<string, { count: number; reset: number }>();
function tooMany(key: string, now = Date.now()): boolean {
  const item = recent.get(key);
  if (!item || item.reset <= now) {
    if (recent.size > 5000) recent.clear();
    recent.set(key, { count: 1, reset: now + BURST_WINDOW_MS });
    return false;
  }
  return ++item.count > BURST_LIMIT;
}

/** 4. Natural-language search → home filters. Public, limited per signed-in user or per client IP. */
export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request, true)) return NextResponse.json({ message: "Origem inválida." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  try {
    const client = await requestClientKey();
    if (client !== "global" && tooMany(client)) return NextResponse.json({ ok: false, error: "Muitas buscas seguidas. Tente de novo em instantes." }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
    const body = await readCommunityBody(request);
    const value = body && typeof body === "object" ? body as Record<string, unknown> : {};
    const user = await getAuthenticatedUser(request).catch(() => null);
    const key = user ? "user:" + user.id : "client:" + client;
    // Categories and cities come from the published catalog, never from the request body.
    const options = await loadSearchOptions();
    const result = await searchWithAi(key, value.q, options.categories, { db: prisma }, options.cities);
    return NextResponse.json(result, { status: result.ok ? 200 : 422, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof CommunityError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
    console.warn("ai-search", "status=error");
    return NextResponse.json({ ok: false, error: AI_BUSY }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
