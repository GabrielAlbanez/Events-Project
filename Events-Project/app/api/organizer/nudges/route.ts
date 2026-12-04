import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { getOrganizerNudges } from "@/lib/services/organizerNudges";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ message: "Entre na sua conta para continuar." }, { status: 401, headers });
    return NextResponse.json(await getOrganizerNudges(user.id), { headers });
  } catch {
    return NextResponse.json({ message: "Não foi possível carregar as sugestões agora." }, { status: 500, headers });
  }
}
