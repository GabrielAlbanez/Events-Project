import { NextRequest, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { validateEvents } from "@/app/(actions)/validateEvents/action";
import { getAuthenticatedAdminId } from "@/lib/adminAuth";
import "@/lib/ai/registerUsage";
import { CommunityError } from "@/lib/community/common";
import { checkOrigin, readCommunityBody } from "@/lib/community/http";
import { archiveExpired, publishableIds, runAiReview } from "@/lib/moderation/aiReview";
import prisma from "@/lib/prisma";
import { readEventImage } from "@/lib/storage/eventImages";
import type { AiReviewMessage } from "@/types/triage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const id = z.string().min(1).max(100);
const ids = z.array(id).min(1).max(25);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("review"), eventId: id }).strict(),
  z.object({ action: z.literal("publish"), ids }).strict(),
  z.object({ action: z.literal("archive"), ids }).strict(),
]);

export async function POST(request: NextRequest) {
  try {
    checkOrigin(request);
    const adminId = await getAuthenticatedAdminId(request);
    if (!adminId) return NextResponse.json({ message: "Acesso restrito ao administrador." }, { status: 403, headers });
    const input = schema.parse(await readCommunityBody(request));
    if (input.action === "archive") return NextResponse.json({ ids: await archiveExpired(prisma, input.ids, adminId) }, { headers });
    if (input.action === "publish") {
      const allowed = await publishableIds(prisma, input.ids);
      if (!allowed.length) return NextResponse.json({ ids: [] }, { headers });
      const result = await validateEvents(allowed, adminId);
      if (result.status !== "success") return NextResponse.json({ message: result.message }, { status: 403, headers });
      return NextResponse.json({ ids: result.validatedEventIds ?? [] }, { headers });
    }
    // One JSON message per line, sent as each step really finishes.
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emit = (message: AiReviewMessage) => {
          try { controller.enqueue(encoder.encode(JSON.stringify(message) + "\n")); } catch { /* The admin closed the page. */ }
        };
        try {
          await runAiReview(input.eventId, adminId, emit, { db: prisma, readStored: readEventImage });
        } catch {
          console.warn("event-ai-review", "status=error");
          emit({ type: "error", stop: false, message: "Não foi possível validar este evento agora." });
        }
        try { controller.close(); } catch { /* Already closed. */ }
      },
    });
    return new Response(stream, { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
  } catch (error) {
    if (error instanceof CommunityError) return NextResponse.json({ message: error.message }, { status: error.status, headers });
    if (error instanceof ZodError) return NextResponse.json({ message: "Confira os eventos selecionados." }, { status: 400, headers });
    return NextResponse.json({ message: "Não foi possível concluir. Tente novamente." }, { status: 503, headers });
  }
}
