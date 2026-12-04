import { z } from "zod";
import { TESTIMONIAL_EVENT_MAX, TESTIMONIAL_QUOTE_MAX, TESTIMONIAL_QUOTE_MIN } from "@/lib/growth/marketing";

const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

export const testimonialInputSchema = z.object({
  quote: z.string().transform(clean).pipe(z.string().min(TESTIMONIAL_QUOTE_MIN, `Escreva pelo menos ${TESTIMONIAL_QUOTE_MIN} caracteres.`).max(TESTIMONIAL_QUOTE_MAX, `Use no máximo ${TESTIMONIAL_QUOTE_MAX} caracteres.`)),
  eventName: z.string().transform(clean).pipe(z.string().max(TESTIMONIAL_EVENT_MAX)).optional().transform((value) => value || null),
  consent: z.literal(true, { message: "Autorize a publicação para enviar." }),
}).strict();
export type TestimonialInput = z.input<typeof testimonialInputSchema>;

export const testimonialReviewSchema = z.object({ id: z.string().min(1).max(64), status: z.enum(["APPROVED", "REJECTED", "PENDING"]) }).strict();
