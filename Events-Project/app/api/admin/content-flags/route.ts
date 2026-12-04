import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAdminId } from "@/lib/adminAuth";
import { checkOrigin, communityError, readCommunityBody } from "@/lib/community/http";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const schema = z.object({ id: z.string().min(1).max(64), status: z.enum(["DISMISSED", "HANDLED", "OPEN"]) }).strict();

export async function POST(request: NextRequest) {
  try {
    checkOrigin(request);
    const adminId = await getAuthenticatedAdminId(request);
    if (!adminId) return NextResponse.json({ message: "Acesso restrito ao administrador." }, { status: 403, headers });
    const input = schema.parse(await readCommunityBody(request));
    const reviewed = input.status === "OPEN" ? { reviewedAt: null, reviewedById: null } : { reviewedAt: new Date(), reviewedById: adminId };
    const changed = await prisma.contentFlag.updateMany({ where: { id: input.id }, data: { status: input.status, ...reviewed } });
    return NextResponse.json({ changed: changed.count }, { status: changed.count ? 200 : 404, headers });
  } catch (error) { return communityError(error); }
}
