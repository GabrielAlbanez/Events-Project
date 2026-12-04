/*
 * One-time hand-off between the event form and the event page: right after the automatic triage publishes
 * an event, the page offers the promo kit as the next step. Only the event id is stored, in this tab only.
 */
const KEY = "eventmap:promo-kit-next";

export function markPromoKitNextStep(eventId: string): void {
  try { window.sessionStorage.setItem(KEY, eventId); } catch { /* private mode: the kit stays one click away */ }
}

/** True once for the event that was just published; clears the mark. */
export function takePromoKitNextStep(eventId: string): boolean {
  try {
    if (window.sessionStorage.getItem(KEY) !== eventId) return false;
    window.sessionStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
