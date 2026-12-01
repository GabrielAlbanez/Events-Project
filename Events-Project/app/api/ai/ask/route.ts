import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import "@/lib/ai/registerUsage";
import { isAllowedRequestOrigin } from "@/lib/publicUrl";
import { requestClientKey } from "@/lib/rateLimit";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { askEvent } from "@/lib/ai/assistant";
import { AI_BUSY } from "@/lib/ai/service";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** "Pergunte sobre o evento". Public, limited per signed-in user or per client IP. */
export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request, true)) return NextResponse.json({ message: "Origem inválida." }, { status: 403 });
  try {
    const body: unknown = await request.json().catch(() => null);
    const value = body && typeof body === "object" ? body as Record<string, unknown> : {};
    const user = await getAuthenticatedUser(request).catch(() => null);
    const key = user ? "user:" + user.id : "client:" + await requestClientKey();
    const result = await askEvent(key, value.eventId, value.question, { db: prisma });
    return NextResponse.json(result, { status: result.ok ? 200 : 422, headers: { "Cache-Control": "no-store" } });
  } catch {
    console.warn("ai-ask", "status=error");
    return NextResponse.json({ ok: false, error: AI_BUSY }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
