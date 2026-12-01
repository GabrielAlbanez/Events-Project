import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { eventTriageTimeline } from "@/lib/moderation/timeline";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/** Step-by-step triage: only the event's organizer and admins. Others get the same 404 as a missing event. */
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ message: "Entre na sua conta para continuar." }, { status: 401, headers: noStore });
    const timeline = await eventTriageTimeline(prisma, params.id, user);
    if (!timeline) return NextResponse.json({ message: "Evento não encontrado." }, { status: 404, headers: noStore });
    return NextResponse.json({ timeline }, { headers: noStore });
  } catch {
    console.warn("event-triage-timeline", "status=error");
    return NextResponse.json({ message: "Não foi possível carregar o passo a passo agora." }, { status: 503, headers: noStore });
  }
}
