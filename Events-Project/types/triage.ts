/** Step-by-step triage, shared by lib/moderation, the API and the UI. */
export type TriageStepId = "data" | "source" | "cover" | "safety" | "trust" | "ai";
/** pass: fine; fix: the organizer adjusts; review: a person checks; skipped: did not run. */
export type TriageStepStatus = "pass" | "fix" | "review" | "skipped";
export type TriageApplied = "published" | "changes" | "admin";
/** Why the AI step did not run. */
export type TriageSkipReason = "off" | "not-needed" | "no-answer" | "not-imported" | "expired";
/** Result of "Validar com IA". It only labels the event: an admin still decides. */
export type AiReviewResult = "approved" | "check" | "risk" | "expired";

/** Stored in EventModeration.steps. */
export interface TriageRecordItem { id: TriageStepId; status: TriageStepStatus; messages: string[]; reason?: TriageSkipReason }
export interface TriageRecord { v: 1; applied: TriageApplied; items: TriageRecordItem[]; review?: { result: AiReviewResult; by: string | null } }

/** One line of the POST /api/admin/events/ai-review stream (NDJSON). */
export type AiReviewMessage =
  | { type: "step"; item: TriageRecordItem }
  | { type: "done"; result: AiReviewResult; reasons: string[]; aiUsed: boolean; trust: "NEW" | "TESTING" | "TRUSTED"; createdAt: string }
  /** stop: the whole run pauses (quota or AI unavailable). Otherwise only this event failed. */
  | { type: "error"; message: string; stop: boolean };

/** What a viewer may see. Organizers never receive detection details of "review" steps or admin names. */
export interface TriageStepView { id: TriageStepId; label: string; description: string; status: TriageStepStatus; messages: string[] }
export type TriageTimelineEntry =
  | { kind: "action"; id: string; at: string; title: string; by: string; note: string | null }
  | { kind: "triage"; id: string; at: string; title: string; by: string; outcome: TriageApplied; summary: string; detailed: boolean; aiUsed: boolean; steps: TriageStepView[] };
export interface TriageTimeline {
  event: { id: string; name: string };
  viewer: "organizer" | "admin";
  /** Oldest first. */
  entries: TriageTimelineEntry[];
  current: { status: "DRAFT" | "PENDING" | "CHANGES_REQUESTED" | "PUBLISHED" | "CANCELLED" | "ENDED"; label: string; detail: string; waitingFor: "team" | "organizer" | "none" };
}
