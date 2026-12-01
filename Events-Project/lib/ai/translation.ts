import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { geminiText, textAiEnabled, type GeminiFetch } from "../gemini/client";
import type { EventTranslationText, TranslationLang } from "../../types/ai";
import { UNTRUSTED, noContacts, parseJson, str } from "./features";
import { consumeAiQuota } from "./quota";

export interface TranslationDeps { db: PrismaClient; env?: Record<string, string | undefined>; now?: () => Date; fetch?: GeminiFetch }
export const isTranslationLang = (value: unknown): value is TranslationLang => value === "en" || value === "es";
const LANGUAGE: Record<TranslationLang, string> = { en: "inglês", es: "espanhol" };
const MAX_CHARS = 5000;
const schema = { type: "OBJECT", properties: { titulo: { type: "STRING" }, descricao: { type: "STRING" } }, required: ["titulo", "descricao"] };

/** Published events only. Translated once per language and version of the text, then read from the database. */
export async function translateEvent(eventId: unknown, lang: TranslationLang, deps: TranslationDeps): Promise<EventTranslationText | null> {
  if (typeof eventId !== "string" || !eventId || eventId.length > 100) return null;
  const event = await deps.db.events.findUnique({ where: { id: eventId }, select: { id: true, status: true, nome: true, descricao: true } });
  if (!event || event.status !== "PUBLISHED" || event.descricao.trim().length < 20 || event.descricao.length > MAX_CHARS) return null;
  const contentHash = createHash("sha256").update(JSON.stringify(["v1", event.nome, event.descricao])).digest("hex");
  const where = { eventId_lang: { eventId: event.id, lang } };
  const stored = await deps.db.eventTranslation.findUnique({ where });
  if (stored && stored.contentHash === contentHash) return { title: stored.title, description: stored.description };
  const env = deps.env ?? process.env;
  if (!textAiEnabled(env)) return null;
  if (!await consumeAiQuota(deps.db as unknown as Pick<Prisma.TransactionClient, "verificationToken">, "translate", "global", deps.now?.() ?? new Date())) return null;
  const system = [
    `Você traduz anúncios de eventos do português do Brasil para ${LANGUAGE[lang]}.`,
    UNTRUSTED,
    "Traduza fielmente, sem resumir, sem acrescentar e sem comentar. Mantenha nomes próprios, datas, horários, valores e quebras de parágrafo.",
  ].join("\n");
  const text = `"""\nTítulo: ${event.nome.replace(/"{3,}/g, "\"")}\nDescrição: ${event.descricao.replace(/"{3,}/g, "\"")}\n"""`;
  const data = parseJson(await geminiText({ system, parts: [{ text }], schema, publicText: true, maxOutputTokens: 4000 }, { env, fetch: deps.fetch, timeoutMs: 25000 }, "ai-translate"));
  const title = noContacts(str(data?.titulo, 200)), description = noContacts(str(data?.descricao, 8000));
  // A very short result means a refusal or a cut answer.
  if (title.length < 2 || description.length < event.descricao.trim().length * 0.4) return null;
  await deps.db.eventTranslation.upsert({ where, create: { eventId: event.id, lang, contentHash, title, description }, update: { contentHash, title, description } }).catch(() => undefined);
  return { title, description };
}
