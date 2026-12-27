import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdminId } from "@/lib/adminAuth";
import { listAdminEvents } from "@/lib/services/adminEvents";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  try {
    if (!await getAuthenticatedAdminId(request)) return NextResponse.json({ message: "Acesso negado." }, { status: 403 });
    return NextResponse.json(await listAdminEvents());
  } catch { return NextResponse.json({ message: "Não foi possível carregar eventos." }, { status: 503 }); }
}
