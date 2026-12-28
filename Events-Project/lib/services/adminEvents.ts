import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { storedAiReview } from "@/lib/moderation/aiReviewRules";
import { publicEventSelect } from "@/lib/eventQueries";

const adminEventSelect = {
  ...publicEventSelect,
  reviewNote: true,
  updatedAt: true,
  moderations: {
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { verdict: true, trust: true, reasons: true, aiUsed: true, steps: true, createdAt: true },
  },
} satisfies Prisma.EventsSelect;

/**
 * Every event the admin can review, latest update first: the body of GET /api/admin/events.
 * Authenticate the admin before calling; the rows include review notes and triage data.
 */
export async function listAdminEvents() {
  const events = await prisma.events.findMany({
    where: { status: { not: "DRAFT" } },
    select: adminEventSelect,
    orderBy: { updatedAt: "desc" },
  });
  // Latest automatic triage only; reasons are plain strings written by the triage.
  return events.map(({ moderations, updatedAt, ...event }) => {
    const latest = moderations[0];
    return {
      ...event,
      triage: latest ? {
        verdict: latest.verdict, trust: latest.trust,
        reasons: Array.isArray(latest.reasons) ? latest.reasons.filter((reason): reason is string => typeof reason === "string") : [],
        aiUsed: latest.aiUsed, createdAt: latest.createdAt.toISOString(),
        aiReview: storedAiReview(latest, updatedAt),
      } : null,
    };
  });
}

export type AdminEventRow = Awaited<ReturnType<typeof listAdminEvents>>[number];
