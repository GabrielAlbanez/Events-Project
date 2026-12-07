import { NextRequest, NextResponse } from "next/server";
import { verifyDigestToken } from "@/lib/digestToken";
import { unsubscribeDigest } from "@/lib/services/digestSettings";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };
const page = (request: NextRequest, query: string) => new URL(`/resumo/cancelar?${query}`, request.nextUrl.origin);

/**
 * GET never changes anything (mail scanners open links): it leads to the confirmation page with a one-click button.
 * POST unsubscribes without login, from that button or from the mail client's RFC 8058 one-click
 * (`List-Unsubscribe=One-Click`), and is idempotent.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  return NextResponse.redirect(page(request, `token=${encodeURIComponent(token)}`), { status: 303, headers: noStore });
}

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const field = form?.get("token");
  const token = request.nextUrl.searchParams.get("token") ?? (typeof field === "string" ? field : null);
  const oneClick = form?.get("List-Unsubscribe") === "One-Click";
  const userId = verifyDigestToken(token);
  if (!userId) {
    return oneClick
      ? NextResponse.json({ error: "invalid_token" }, { status: 400, headers: noStore })
      : NextResponse.redirect(page(request, "status=invalido"), { status: 303, headers: noStore });
  }
  try {
    await unsubscribeDigest(userId);
  } catch {
    console.warn("digest-unsubscribe-failed");
    return oneClick
      ? NextResponse.json({ error: "failed" }, { status: 500, headers: noStore })
      : NextResponse.redirect(page(request, "status=erro"), { status: 303, headers: noStore });
  }
  return oneClick
    ? NextResponse.json({ ok: true }, { headers: noStore })
    : NextResponse.redirect(page(request, "status=ok"), { status: 303, headers: noStore });
}
