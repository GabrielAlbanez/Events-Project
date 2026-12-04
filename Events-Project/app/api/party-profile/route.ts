import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { CommunityError } from "@/lib/community/common";
import { checkOrigin, communityError, readCommunityBody } from "@/lib/community/http";
import { partyProfileSnapshot, updatePartyProfile } from "@/lib/partyConnections/profile";
import { flagContent } from "@/lib/moderation/contentFlags";
import prisma from "@/lib/prisma";
import { partySavedProfileSchema } from "@/schemas/partyConnections";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function GET(request: NextRequest) {
  try {
    const actor = await getAuthenticatedUser(request);
    if (!actor) throw new CommunityError(401, "Entre na sua conta.");
    return NextResponse.json(await partyProfileSnapshot(actor), { headers });
  } catch (error) { return communityError(error); }
}
export async function PUT(request: NextRequest) {
  try {
    checkOrigin(request);
    const actor = await getAuthenticatedUser(request);
    if (!actor) throw new CommunityError(401, "Entre na sua conta.");
    const input = partySavedProfileSchema.parse(await readCommunityBody(request));
    await updatePartyProfile(actor, input);
    await flagContent(prisma, { kind: "PROFILE", sourceId: actor.id, userId: actor.id, text: [input.displayName, input.bio, ...input.interests].join(" · ") });
    return NextResponse.json(await partyProfileSnapshot(actor), { headers });
  } catch (error) { return communityError(error); }
}
