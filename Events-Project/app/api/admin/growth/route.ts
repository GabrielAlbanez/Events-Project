import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdminId } from "@/lib/adminAuth";
import { GROWTH_RANGES, type GrowthRange } from "@/lib/growth/marketing";
import { getGrowthFunnel } from "@/lib/services/growthFunnel";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET(request: NextRequest) {
  try {
    if (!(await getAuthenticatedAdminId(request))) return NextResponse.json({ message: "Acesso restrito ao administrador." }, { status: 403, headers });
    const asked = Number(request.nextUrl.searchParams.get("dias") ?? 30);
    const days: GrowthRange = (GROWTH_RANGES as readonly number[]).includes(asked) ? asked as GrowthRange : 30;
    return NextResponse.json(await getGrowthFunnel(days), { headers });
  } catch {
    return NextResponse.json({ message: "Não foi possível carregar o funil agora." }, { status: 500, headers });
  }
}
