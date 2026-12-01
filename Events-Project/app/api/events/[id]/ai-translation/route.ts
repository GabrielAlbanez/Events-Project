import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import "@/lib/ai/registerUsage";
import { isTranslationLang, translateEvent } from "@/lib/ai/translation";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Translation of a published event. Public and cached: the AI runs once per language and version of the text. */
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const lang = request.nextUrl.searchParams.get("lang");
  if (!isTranslationLang(lang)) return NextResponse.json({ translation: null }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const translation = await translateEvent(params.id, lang, { db: prisma });
    return NextResponse.json({ translation }, { headers: { "Cache-Control": translation ? "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" : "no-store" } });
  } catch {
    console.warn("ai-translate", "status=error");
    return NextResponse.json({ translation: null }, { headers: { "Cache-Control": "no-store" } });
  }
}
