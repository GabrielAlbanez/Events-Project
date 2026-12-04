import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { createAlert } from "@/lib/ai/searchAlerts";
import { checkOrigin, communityError, readCommunityBody } from "@/lib/community/http";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const login = () => NextResponse.json({ message: "Entre para criar avisos." }, { status: 401, headers });

/** The signed-in person's own alerts only. */
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return login();
    const alerts = await prisma.searchAlert.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true, label: true } });
    return NextResponse.json({ alerts }, { headers });
  } catch (error) { return communityError(error); }
}

export async function POST(request: NextRequest) {
  try {
    checkOrigin(request);
    const user = await getAuthenticatedUser(request, { allowImpersonation: false });
    if (!user) return login();
    const result = await createAlert(prisma, user.id, await readCommunityBody(request));
    return NextResponse.json(result, { status: result.ok ? 200 : 422, headers });
  } catch (error) { return communityError(error); }
}

export async function DELETE(request: NextRequest) {
  try {
    checkOrigin(request);
    const user = await getAuthenticatedUser(request, { allowImpersonation: false });
    if (!user) return login();
    const id = request.nextUrl.searchParams.get("id") ?? "";
    if (!/^[\w-]{1,64}$/.test(id)) return NextResponse.json({ message: "Aviso inválido." }, { status: 400, headers });
    const removed = await prisma.searchAlert.deleteMany({ where: { id, userId: user.id } });
    return NextResponse.json({ removed: removed.count }, { headers });
  } catch (error) { return communityError(error); }
}
