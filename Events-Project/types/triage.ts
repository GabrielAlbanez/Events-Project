/** Step-by-step triage, shared by lib/moderation, the API and the UI. */
export type TriageStepId = "data" | "cover" | "safety" | "trust" | "ai";
/** pass: fine; fix: the organizer adjusts; review: a person checks; skipped: did not run. */
export type TriageStepStatus = "pass" | "fix" | "review" | "skipped";
export type TriageApplied = "published" | "changes" | "admin";
/** Why the AI step did not run. */
export type TriageSkipReason = "off" | "not-needed" | "no-answer";

/** Stored in EventModeration.steps. */
export interface TriageRecordItem { id: TriageStepId; status: TriageStepStatus; messages: string[]; reason?: TriageSkipReason }
export interface TriageRecord { v: 1; applied: TriageApplied; items: TriageRecordItem[] }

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
