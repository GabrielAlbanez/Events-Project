"use server";

import { getAuthenticatedAdminId, getAuthenticatedUser } from "@/lib/adminAuth";
import * as promotions from "@/lib/services/promotions";
import type {
  CancelPromotionInput, CreatePromotionInput, EndCourtesyPromotionInput, GrantPromotionInput, MarkPromotionPaidInput, ReviewPromotionInput,
} from "@/schemas/promotions";

// Payment orders speak for the real account holder, so impersonated sessions can only read them.
const resolveAccountHolder = () => getAuthenticatedUser(undefined, { allowImpersonation: false });
const resolveViewer = () => getAuthenticatedUser();
const resolveAdmin = () => getAuthenticatedAdminId();

export async function getPromotionOverview(eventId: string) {
  return promotions.getPromotionOverview(eventId, resolveViewer);
}

export async function createPromotionOrder(input: CreatePromotionInput) {
  return promotions.createPromotionOrder(input, resolveAccountHolder);
}

export async function markPromotionPaid(input: MarkPromotionPaidInput) {
  return promotions.markPromotionPaid(input, resolveAccountHolder);
}

export async function cancelPromotionOrder(input: CancelPromotionInput) {
  return promotions.cancelPromotionOrder(input, resolveAccountHolder);
}

export async function listPromotionReview() {
  return promotions.listPromotionReview(resolveAdmin);
}

export async function reviewPromotion(input: ReviewPromotionInput) {
  return promotions.reviewPromotion(input, resolveAdmin);
}

/** Reminder on Meus eventos: the real account holder's own unpaid orders only. */
export async function listMyPendingPromotions() {
  return promotions.listMyPendingPromotions(resolveAccountHolder);
}

/** Admin: published, upcoming events that can get a courtesy highlight. */
export async function searchPromotableEvents(query: string) {
  return promotions.searchPromotableEvents(query, resolveAdmin);
}

/** Admin: one event by id (shortcut from the event page). */
export async function getPromotableEvent(eventId: string) {
  return promotions.getPromotableEvent(eventId, resolveAdmin);
}

/** Admin: free highlight for any published event; the organizer is notified. */
export async function grantPromotion(input: GrantPromotionInput) {
  return promotions.grantPromotion(input, resolveAdmin);
}

/** Admin: ends a courtesy highlight early (paid ones are untouched). */
export async function endCourtesyPromotion(input: EndCourtesyPromotionInput) {
  return promotions.endCourtesyPromotion(input, resolveAdmin);
}

/** One-page result of a started highlight: the event owner or an admin (read-only, impersonation allowed). */
export async function getPromotionReport(eventId: string, promotionId: string) {
  return promotions.getPromotionReport(eventId, promotionId, resolveViewer, resolveAdmin);
}
