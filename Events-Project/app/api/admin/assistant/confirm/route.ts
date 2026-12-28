import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import "@/lib/ai/registerUsage";
import { requireAssistantAdmin } from "@/lib/assistant/access";
import { AssistantActionError } from "@/lib/assistant/actions";
import { confirmRequestSchema, runConfirmation } from "@/lib/assistant/confirm";
import { CommunityError } from "@/lib/community/common";
import { readCommunityBody } from "@/lib/community/http";
import prisma from "@/lib/prisma";
import type { AssistantConfirmError } from "@/types/assistant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const refuse = (status: number, body: AssistantConfirmError) => NextResponse.json(body, { status, headers });

/** The only way for the assistant to change an event: the admin confirms, once, an action that the server prepared. */
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAssistantAdmin(request);
    const input = confirmRequestSchema.parse(await readCommunityBody(request));
    return NextResponse.json(await runConfirmation(prisma, admin, input), { headers });
  } catch (error) {
    if (error instanceof AssistantActionError) return refuse(error.status, { message: error.message, code: error.code });
    if (error instanceof CommunityError) return refuse(error.status, { message: error.message });
    if (error instanceof ZodError) return refuse(400, { message: "Confirmação inválida." });
    return refuse(503, { message: "Não consegui conferir o resultado. Veja o evento no painel antes de pedir de novo." });
  }
}
