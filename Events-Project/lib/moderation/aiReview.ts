import type { Prisma, PrismaClient } from "@prisma/client";
import { consumeAiQuota } from "../ai/quota";
import { notifyEventAudience } from "../eventNotifications";
import { inspectEventSource, type VerifiedEventImport } from "../aiEvents/provider";
import type { AiAttempt } from "../gemini/client";
import type { AiReviewMessage, TriageRecord, TriageRecordItem, TriageSkipReason } from "../../types/triage";
import { coverStep, dataStep, isExpired, reviewReasons, reviewResult, safetyStep, sameEventName, sourceStep, storedAiReview, type SourceCheck } from "./aiReviewRules";
import { reviewWithGemini, type AiReviewInput, type AiVerdict } from "./gemini";
import { imageMime, readRemoteImage } from "./remoteImage";
import { imageDimensions } from "./rules";
import { organizerTrust } from "./triage";

/**
 * "Validar com IA": an admin asks for the checks of one pending event. It only records the result and
 * never changes the event; publishing the approved ones is a separate confirmation by the admin.
 */
export interface AiReviewDeps {
  db: PrismaClient;
  now?: () => Date;
  env?: Record<string, string | undefined>;
  readStored: (url: string) => Promise<Buffer | null>;
  readRemote?: (url: string, sourceUrl: string) => Promise<Buffer | null>;
  inspect?: (url: string, city?: string, timeoutMs?: number, anyHost?: boolean) => Promise<VerifiedEventImport>;
  review?: (input: AiReviewInput, onAttempts: (attempts: AiAttempt[]) => void) => Promise<AiVerdict | null>;
  consume?: (adminId: string) => Promise<boolean>;
}
const SOURCE_TIMEOUT_MS = 12_000;
const AI_TIMEOUT_MS = 20_000;
/** Text of lib/aiEvents/provider.ts when the page could not be read at all. */
const UNREAD = /^Não foi possível verificar a fonte oficial/;
const QUOTA_MESSAGE = "A cota da IA acabou por agora. O que já foi validado ficou salvo; continue mais tarde.";
const CHANGED_MESSAGE = "O evento mudou ou já foi decidido durante a validação.";

async function checkSource(url: string | undefined, deps: AiReviewDeps): Promise<SourceCheck> {
  if (!url) return { status: "not-imported" };
  try {
    return { status: "ok", verified: await (deps.inspect ?? inspectEventSource)(url, undefined, SOURCE_TIMEOUT_MS, true) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return !message || UNREAD.test(message) ? { status: "unread" } : { status: "unconfirmed", message };
  }
}

export async function runAiReview(eventId: string, adminId: string, emit: (message: AiReviewMessage) => void, deps: AiReviewDeps): Promise<void> {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());
  if (!(deps.env ?? process.env).GEMINI_API_KEY?.trim()) return emit({ type: "error", stop: true, message: "A IA não está configurada neste ambiente." });
  const [event, admin] = await Promise.all([
    db.events.findUnique({ where: { id: eventId }, include: { aiImport: { select: { sourceUrl: true } } } }),
    db.user.findUnique({ where: { id: adminId }, select: { name: true } }),
  ]);
  if (!event || event.status !== "PENDING") return emit({ type: "error", stop: false, message: "Este evento já não está em análise." });

  const items: TriageRecordItem[] = [];
  const step = (item: TriageRecordItem) => { items.push(item); emit({ type: "step", item }); };
  const expired = isExpired(event, now());
  let ai: AiVerdict | null = null;
  step(dataStep(event, now()));

  if (expired) {
    for (const id of ["source", "safety", "ai"] as const) step({ id, status: "skipped", messages: [], reason: "expired" });
  } else {
    const sourceUrl = event.aiImport?.sourceUrl;
    const readImage = async () => {
      if (!event.banner) return null;
      if (event.banner.startsWith("/uploads/")) return deps.readStored(event.banner);
      return sourceUrl ? (deps.readRemote ?? readRemoteImage)(event.banner, sourceUrl) : null;
    };
    const [source, bytes, sameDay, sameImage] = await Promise.all([
      checkSource(sourceUrl, deps),
      readImage().catch(() => null),
      db.events.findMany({ where: { dataInicio: event.dataInicio, id: { not: event.id }, status: { in: ["PENDING", "CHANGES_REQUESTED", "PUBLISHED"] } }, select: { nome: true } }),
      event.bannerHash && event.userId ? db.events.findFirst({ where: { bannerHash: event.bannerHash, id: { not: event.id }, userId: { not: event.userId } }, select: { id: true } }) : null,
    ]);
    const mime = bytes ? imageMime(bytes) : null;
    const image = bytes && mime ? imageDimensions(bytes) : null;
    step(sourceStep(event, source));
    const safety = safetyStep(event, { now: now(), image, duplicateImage: Boolean(sameImage), duplicateEvent: sameDay.some(other => sameEventName(other.nome, event.nome)) });
    step(safety);

    let skipped: TriageSkipReason = "not-needed";
    if (safety.status === "pass") {
      skipped = "no-answer";
      if (!await (deps.consume ?? (key => consumeAiQuota(db, "review", key, now())))(adminId)) return emit({ type: "error", stop: true, message: QUOTA_MESSAGE });
      let attempts: AiAttempt[] = [];
      const review = deps.review ?? ((input: AiReviewInput, onAttempts: (list: AiAttempt[]) => void) => reviewWithGemini(input, { timeoutMs: AI_TIMEOUT_MS, logTag: "event-review-ai", onAttempts }));
      ai = await review({ name: event.nome, description: event.descricao, category: event.category, image: bytes && mime ? { bytes, mime } : null }, list => { attempts = list; }).catch(() => null);
      if (!ai && attempts.some(attempt => attempt.outcome === "429")) return emit({ type: "error", stop: true, message: QUOTA_MESSAGE });
    }
    step(coverStep(event, { now: now(), image, ai, skipped }));
  }

  const result = reviewResult(items, expired);
  const reasons = reviewReasons(items);
  const trust = event.userId ? await organizerTrust(db, event.userId) : "NEW";
  const record: TriageRecord = { v: 1, applied: "admin", items, review: { result, by: admin?.name ?? null } };
  const createdAt = await db.$transaction(async tx => {
    // The result describes exactly the version that was read.
    if (!await tx.events.findFirst({ where: { id: event.id, status: "PENDING", updatedAt: event.updatedAt }, select: { id: true } })) return null;
    const at = now();
    await tx.eventModeration.create({ data: {
      eventId: event.id, verdict: result === "approved" ? "GREEN" : result === "risk" ? "RED" : "YELLOW", trust, reasons, aiUsed: Boolean(ai),
      steps: record as unknown as Prisma.InputJsonValue, createdAt: at,
    } });
    return at;
  });
  emit(createdAt ? { type: "done", result, reasons, aiUsed: Boolean(ai), trust, createdAt: createdAt.toISOString() } : { type: "error", stop: false, message: CHANGED_MESSAGE });
}

/** Ids an admin may publish in bulk: pending, approved by the latest run and unchanged since. */
export async function publishableIds(db: PrismaClient, ids: string[], now = new Date()): Promise<string[]> {
  const events = await db.events.findMany({
    where: { id: { in: ids }, status: "PENDING" },
    select: { id: true, updatedAt: true, dataInicio: true, dataFim: true, moderations: { orderBy: { createdAt: "desc" }, take: 1, select: { steps: true, createdAt: true } } },
  });
  return events.filter(event => {
    const review = event.moderations[0] ? storedAiReview(event.moderations[0], event.updatedAt) : null;
    return review?.result === "approved" && !review.stale && !isExpired(event, now);
  }).map(event => event.id);
}

const EXPIRED_NOTE = "A data do evento já passou. Atualize as datas e envie de novo, se ele for acontecer.";

/**
 * Takes expired pending events out of the queue. Never ENDED: that status is public and these events were
 * never approved. Imported/admin events become private drafts; an organizer's event goes back with a note.
 */
export async function archiveExpired(db: PrismaClient, ids: string[], adminId: string, now = new Date()): Promise<string[]> {
  return db.$transaction(async tx => {
    const admin = await tx.user.findUnique({ where: { id: adminId }, select: { name: true } });
    const events = await tx.events.findMany({
      where: { id: { in: ids }, status: "PENDING" },
      select: { id: true, nome: true, userId: true, dataInicio: true, dataFim: true, updatedAt: true, aiImport: { select: { id: true } }, user: { select: { role: true } } },
    });
    const changed: string[] = [];
    for (const event of events.filter(item => isExpired(item, now))) {
      const draft = Boolean(event.aiImport) || event.user?.role === "ADMIN" || !event.userId;
      const data = draft ? { status: "DRAFT" as const, validate: false } : { status: "CHANGES_REQUESTED" as const, validate: false, reviewNote: EXPIRED_NOTE };
      if (!(await tx.events.updateMany({ where: { id: event.id, status: "PENDING", updatedAt: event.updatedAt }, data })).count) continue;
      await tx.eventHistory.create({ data: {
        eventId: event.id, eventName: event.nome, promoterId: event.userId, actorId: adminId, actorName: admin?.name,
        action: draft ? "UPDATED" : "CHANGES_REQUESTED", note: draft ? "Retirado da fila: a data já passou." : EXPIRED_NOTE, createdAt: now,
      } });
      if (!draft) await notifyEventAudience(tx, { id: event.id, nome: event.nome, userId: event.userId, status: "CHANGES_REQUESTED" }, { title: "Correção solicitada", message: EXPIRED_NOTE });
      changed.push(event.id);
    }
    return changed;
  }, { timeout: 20000 });
}
