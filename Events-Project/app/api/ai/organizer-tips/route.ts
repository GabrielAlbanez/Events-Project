import { NextRequest, NextResponse } from "next/server";
import { getPromoterInsights } from "@/app/(actions)/engagement/action";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import "@/lib/ai/registerUsage";
import { organizerTips } from "@/lib/ai/organizerTips";
import { AI_BUSY } from "@/lib/ai/service";
import { checkOrigin, communityError, readCommunityBody } from "@/lib/community/http";
import { CommunityError } from "@/lib/community/common";
import { parseInsightsPeriod } from "@/lib/organizerInsights";
import prisma from "@/lib/prisma";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const schema = z.object({ period: z.string().max(10) }).strict();

/** Tips about the signed-in organizer's own events. */
export async function POST(request: NextRequest) {
  try {
    checkOrigin(request);
    const user = await getAuthenticatedUser(request, { allowImpersonation: false });
    if (!user || (user.role !== "PROMOTER" && user.role !== "ADMIN")) return NextResponse.json({ ok: false, error: "Entre com uma conta de organizador." }, { status: 403, headers });
    const input = schema.parse(await readCommunityBody(request));
    const insights = await getPromoterInsights({ period: parseInsightsPeriod(input.period) });
    if (!insights.ok) return NextResponse.json({ ok: false, error: insights.message }, { status: 422, headers });
    const rows = await prisma.events.findMany({ where: { userId: user.id, id: { in: insights.data.events.map(event => event.id) } }, select: { id: true, category: true, isFree: true, priceCents: true, descricao: true } });
    const details = new Map(rows.map(row => [row.id, row]));
    const result = await organizerTips(user.id, insights.data.events.flatMap(event => {
      const row = details.get(event.id);
      return row ? [{ id: event.id, nome: event.nome, status: event.status, category: row.category, dataInicio: event.dataInicio, priceLabel: row.isFree ? "gratuito" : row.priceCents > 0 ? `R$ ${(row.priceCents / 100).toFixed(2)}` : "valor não informado", descriptionLength: row.descricao.length, views: event.views, ticketClicks: event.ticketClicks, favorites: event.favorites, registrations: event.registrations, checkIns: event.checkIns, waitlisted: event.breakdown.waitlisted, capacity: event.capacity }] : [];
    }), { db: prisma });
    return NextResponse.json(result, { status: result.ok ? 200 : 422, headers });
  } catch (error) {
    if (error instanceof CommunityError || error instanceof z.ZodError) return communityError(error);
    console.warn("ai-advice", "status=error");
    return NextResponse.json({ ok: false, error: AI_BUSY }, { status: 503, headers });
  }
}
