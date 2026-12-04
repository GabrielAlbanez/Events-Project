import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { CommunityError } from "@/lib/community/common";
import { checkOrigin, communityError, readCommunityBody } from "@/lib/community/http";
import { chatHistory, sendChatMessage } from "@/lib/eventChat/service";
import { flagContent } from "@/lib/moderation/contentFlags";
import prisma from "@/lib/prisma";
import { eventChatHistorySchema, eventChatSendSchema } from "@/schemas/eventChat";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET(request: NextRequest, props: { params: Promise<{ eventId: string }> }) {
  const params = await props.params;
  try {
    const input = eventChatHistorySchema.parse({ before: request.nextUrl.searchParams.get("before") ?? undefined, after: request.nextUrl.searchParams.get("after") ?? undefined });
    return NextResponse.json(await chatHistory(params.eventId, await getAuthenticatedUser(request), input), { headers });
  } catch (error) { return communityError(error); }
}
export async function POST(request: NextRequest, props: { params: Promise<{ eventId: string }> }) {
  const params = await props.params;
  try {
    checkOrigin(request);
    const actor = await getAuthenticatedUser(request);
    if (!actor) throw new CommunityError(401, "Entre na sua conta para participar.");
    const result = await sendChatMessage(params.eventId, actor, eventChatSendSchema.parse(await readCommunityBody(request)));
    // Server rules only, after the message is saved: nothing is blocked and nothing leaves the site.
    if (!result.duplicate) await flagContent(prisma, { kind: "CHAT", sourceId: String(result.message.id), userId: actor.id, eventId: params.eventId, text: result.message.text });
    return NextResponse.json(result, { headers });
  } catch (error) { return communityError(error); }
}
