import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { consumeAiQuota } from "@/lib/ai/quota";
import "@/lib/ai/registerUsage";
import { requireAssistantAdmin } from "@/lib/assistant/access";
import { logAction } from "@/lib/assistant/actions";
import { ASSISTANT_DOWN, assistantRequestSchema, runAssistantShortcut, runAssistantTurn } from "@/lib/assistant/chat";
import { CommunityError } from "@/lib/community/common";
import { readCommunityBody } from "@/lib/community/http";
import { geminiEnabled } from "@/lib/gemini/client";
import prisma from "@/lib/prisma";
import type { AssistantMessage } from "@/types/assistant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const refuse = (status: number, message: string) => NextResponse.json({ message }, { status, headers });

/** Conversation with the admin assistant. It reads and prepares actions; only the confirm route changes an event. */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAssistantAdmin(request);
    const input = assistantRequestSchema.parse(await readCommunityBody(request));

    if ("message" in input) {
      const stop = async (status: number, message: string) => {
        await logAction(prisma, { adminId: user.id, tool: "chat", phrase: input.message, status: "FAILED", result: message });
        return refuse(status, message);
      };
      if (!geminiEnabled()) return await stop(503, ASSISTANT_DOWN);
      if (!await consumeAiQuota(prisma, "assistant", user.id)) return await stop(429, "Você chegou ao limite de pedidos à Mira por agora. Tente mais tarde ou use os atalhos.");
    }

    // One JSON message per line, sent as each step really finishes.
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emit = (message: AssistantMessage) => {
          try { controller.enqueue(encoder.encode(JSON.stringify(message) + "\n")); } catch { /* The admin closed the page. */ }
        };
        await ("message" in input
          ? runAssistantTurn(user.id, input, emit, { db: prisma })
          : runAssistantShortcut(user.id, input.tool, input.params, emit, { db: prisma }));
        try { controller.close(); } catch { /* Already closed. */ }
      },
    });
    return new Response(stream, { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
  } catch (error) {
    if (error instanceof CommunityError) return refuse(error.status, error.message);
    if (error instanceof ZodError) return refuse(400, "Não entendi o pedido. Escreva em até 500 caracteres.");
    return refuse(503, "Não foi possível concluir. Tente novamente.");
  }
}
