import prisma from "@/lib/prisma";
import { profileMediaUrl } from "@/lib/profileMediaUrl";
import { testimonialInputSchema, testimonialReviewSchema } from "@/schemas/testimonials";

export type TestimonialStatusValue = "PENDING" | "APPROVED" | "REJECTED";
export type MyTestimonial = { quote: string; eventName: string | null; status: TestimonialStatusValue; updatedAt: string };
export type PublicTestimonial = { id: string; quote: string; eventName: string | null; name: string; image: string | null };
export type AdminTestimonial = PublicTestimonial & { status: TestimonialStatusValue; updatedAt: string; userId: string };

export class TestimonialError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Only organizers with a published or past event can leave a testimonial. */
export async function canLeaveTestimonial(userId: string): Promise<boolean> {
  return (await prisma.events.count({ where: { userId, status: { in: ["PUBLISHED", "ENDED"] } } })) > 0;
}

export async function getMyTestimonial(userId: string): Promise<{ eligible: boolean; testimonial: MyTestimonial | null }> {
  const [eligible, row] = await Promise.all([
    canLeaveTestimonial(userId),
    prisma.organizerTestimonial.findUnique({ where: { userId }, select: { quote: true, eventName: true, status: true, updatedAt: true } }),
  ]);
  return { eligible, testimonial: row ? { ...row, updatedAt: row.updatedAt.toISOString() } : null };
}

/** Any edit goes back to review: an approved quote never changes on the public page without an admin. */
export async function saveMyTestimonial(userId: string, input: unknown): Promise<MyTestimonial> {
  const data = testimonialInputSchema.parse(input);
  if (!(await canLeaveTestimonial(userId))) throw new TestimonialError("Publique um evento antes de enviar seu depoimento.", 403);
  const now = new Date();
  const fields = { quote: data.quote, eventName: data.eventName, status: "PENDING" as const, consentAt: now, reviewedBy: null, reviewedAt: null };
  const row = await prisma.organizerTestimonial.upsert({ where: { userId }, create: { userId, ...fields }, update: fields, select: { quote: true, eventName: true, status: true, updatedAt: true } });
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

/** Withdrawing consent removes the quote entirely. */
export async function deleteMyTestimonial(userId: string): Promise<void> {
  await prisma.organizerTestimonial.deleteMany({ where: { userId } });
}

const withUser = { id: true, quote: true, eventName: true, status: true, updatedAt: true, userId: true, user: { select: { name: true, image: true } } } as const;
const publicShape = (row: { id: string; quote: string; eventName: string | null; user: { name: string | null; image: string | null } }): PublicTestimonial =>
  ({ id: row.id, quote: row.quote, eventName: row.eventName, name: row.user.name?.trim() || "Organizador no EventMap", image: profileMediaUrl(row.user.image) });

/** Approved quotes for the sales pages. Empty on any failure: the page simply hides the section. */
export async function listApprovedTestimonials(limit = 6): Promise<PublicTestimonial[]> {
  try {
    const rows = await prisma.organizerTestimonial.findMany({
      where: { status: "APPROVED", user: { suspendedAt: null } }, orderBy: { reviewedAt: "desc" }, take: Math.min(12, Math.max(1, limit)), select: withUser,
    });
    return rows.map(publicShape);
  } catch {
    return [];
  }
}

export async function listTestimonialsForAdmin(status?: TestimonialStatusValue): Promise<AdminTestimonial[]> {
  const rows = await prisma.organizerTestimonial.findMany({ where: status ? { status } : {}, orderBy: { updatedAt: "desc" }, take: 100, select: withUser });
  return rows.map((row) => ({ ...publicShape(row), status: row.status, updatedAt: row.updatedAt.toISOString(), userId: row.userId }));
}

export async function reviewTestimonial(adminId: string, input: unknown): Promise<boolean> {
  const data = testimonialReviewSchema.parse(input);
  const reviewed = data.status === "PENDING" ? { reviewedBy: null, reviewedAt: null } : { reviewedBy: adminId, reviewedAt: new Date() };
  const changed = await prisma.organizerTestimonial.updateMany({ where: { id: data.id }, data: { status: data.status, ...reviewed } });
  return changed.count > 0;
}
