import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import "@/lib/ai/registerUsage";
import { isAllowedRequestOrigin } from "@/lib/publicUrl";
import { requestClientKey } from "@/lib/rateLimit";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { planOuting } from "@/lib/ai/assistant";
import { AI_BUSY } from "@/lib/ai/service";
import { loadSearchOptions } from "@/lib/ai/searchOptions";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** "Achar meu rolê". Public, limited per signed-in user or per client IP; reads the request with the same AI search as /api/ai/search. */
export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request, true)) return NextResponse.json({ message: "Origem inválida." }, { status: 403 });
  try {
    const body: unknown = await request.json().catch(() => null);
    const value = body && typeof body === "object" ? body as Record<string, unknown> : {};
    const user = await getAuthenticatedUser(request).catch(() => null);
    const key = user ? "user:" + user.id : "client:" + await requestClientKey();
    const result = await planOuting(key, value.text, { db: prisma, searchOptions: loadSearchOptions });
    return NextResponse.json(result, { status: result.ok ? 200 : 422, headers: { "Cache-Control": "no-store" } });
  } catch {
    console.warn("ai-plan", "status=error");
    return NextResponse.json({ ok: false, error: AI_BUSY }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
