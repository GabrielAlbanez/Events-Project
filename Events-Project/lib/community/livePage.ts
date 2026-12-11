import type { CommunityAnnouncement, CommunityQuestion } from "@/types/community";

/** Pure helpers for the live event page (status pill, question lists, "Nova" badge). No React, so they can be tested in Node. */
export type LiveRealtime = "connecting" | "live" | "fallback" | "denied";
export type LiveState = LiveRealtime | "offline" | "error";
export type QuestionFilter = "pending" | "answered";

const LIVE_LABELS: Record<LiveState, string> = {
  live: "Ao vivo",
  connecting: "Conectando...",
  fallback: "Sem tempo real · atualiza sozinho",
  denied: "Tempo real indisponível",
  offline: "Sem rede",
  error: "Falha ao atualizar",
};

export function liveState(online: boolean, error: string, realtime: LiveRealtime): LiveState {
  if (!online) return "offline";
  if (error) return "error";
  return realtime;
}

export const liveLabel = (state: LiveState) => LIVE_LABELS[state];

/** "agora", "há 20 s", "há 3 min", "há 2 h", "há 4 dias". Seconds step by 10, matching the 10 s refresh of the pill. */
export function timeAgo(iso: string | null | undefined, now: number): string {
  const at = iso ? Date.parse(iso) : Number.NaN;
  if (Number.isNaN(at)) return "";
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  if (seconds < 10) return "agora";
  if (seconds < 60) return `há ${Math.floor(seconds / 10) * 10} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}

const newest = (left: { createdAt: string }, right: { createdAt: string }) => (Date.parse(right.createdAt) || 0) - (Date.parse(left.createdAt) || 0);
export const isAnswered = (question: CommunityQuestion) => question.answer.trim().length > 0;

export function questionCounts(questions: CommunityQuestion[]): Record<QuestionFilter, number> {
  const answered = questions.filter(isAnswered).length;
  return { pending: questions.length - answered, answered };
}

/** Team view: one filter, newest first. Questions being edited stay visible so a refresh never removes an open draft. */
export function teamQuestions(questions: CommunityQuestion[], filter: QuestionFilter, keep: ReadonlySet<string> = new Set()): CommunityQuestion[] {
  return questions.filter(question => keep.has(question.id) || (filter === "pending" ? !isAnswered(question) : isAnswered(question))).sort(newest);
}

/** Participant view: highlighted, then their own, then the rest; newest first inside each group. */
export function participantQuestions(questions: CommunityQuestion[]): CommunityQuestion[] {
  const rank = (question: CommunityQuestion) => question.highlighted ? 0 : question.mine ? 1 : 2;
  return [...questions].sort((left, right) => rank(left) - rank(right) || newest(left, right));
}

/** Newest first on screen only; archived notices go to the end. */
export function orderedAnnouncements(announcements: CommunityAnnouncement[]): CommunityAnnouncement[] {
  return [...announcements].sort((left, right) => Number(left.archived) - Number(right.archived) || newest(left, right));
}

export const NEW_QUESTION_WINDOW_MS = 24 * 60 * 60 * 1000;
export const questionVisitKey = (eventId: string, userId: string) => `eventmap:community-questions-seen:${eventId}:${userId}`;

type VisitStorage = Pick<Storage, "getItem" | "setItem">;

/** Last time this person opened Perguntas on this device. Missing, invalid or blocked storage falls back to the last 24 h. */
export function readQuestionVisit(storage: VisitStorage | null | undefined, key: string, now: number): number {
  const fallback = now - NEW_QUESTION_WINDOW_MS;
  if (!storage) return fallback;
  try {
    const saved = Number(storage.getItem(key));
    return Number.isFinite(saved) && saved > 0 && saved <= now ? saved : fallback;
  } catch { return fallback; }
}

export function saveQuestionVisit(storage: VisitStorage | null | undefined, key: string, now: number): void {
  try { storage?.setItem(key, String(now)); } catch { /* private mode: the 24 h rule keeps working */ }
}

export const isNewQuestion = (question: CommunityQuestion, since: number) => !isAnswered(question) && (Date.parse(question.createdAt) || 0) > since;

/**
 * Unsent drafts survive a refresh in this tab (sessionStorage): one key per event for the announcement, one per question for the team answer.
 * The user id is part of the key, so another organizer signing in on the same browser never sees someone else's draft.
 */
export const announcementDraftKey = (eventId: string, userId: string) => `eventmap:announcement-draft:${eventId}:${userId}`;
export const answerDraftKey = (eventId: string, questionId: string, userId: string) => `eventmap:answer-draft:${eventId}:${questionId}:${userId}`;
export type AnnouncementDraft = { title: string; text: string };
export type AnswerDraft = { answer: string; highlighted: boolean };
type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function readDraftRecord(storage: DraftStorage | null | undefined, key: string): Record<string, unknown> | null {
  try {
    const raw = storage?.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch { return null; }
}

export function readAnnouncementDraft(storage: DraftStorage | null | undefined, eventId: string, userId: string): AnnouncementDraft {
  const saved = readDraftRecord(storage, announcementDraftKey(eventId, userId));
  return { title: typeof saved?.title === "string" ? saved.title : "", text: typeof saved?.text === "string" ? saved.text : "" };
}

export function readAnswerDraft(storage: DraftStorage | null | undefined, eventId: string, questionId: string, userId: string): AnswerDraft | null {
  const saved = readDraftRecord(storage, answerDraftKey(eventId, questionId, userId));
  return typeof saved?.answer === "string" && saved.answer.trim() ? { answer: saved.answer, highlighted: saved.highlighted === true } : null;
}

/** Saves the draft, or removes the key when there is nothing typed (null clears it, e.g. after a successful send). Never throws. */
export function saveDraft(storage: DraftStorage | null | undefined, key: string, draft: AnnouncementDraft | AnswerDraft | null): void {
  try {
    const empty = !draft || Object.values(draft).every(value => typeof value !== "string" || !value.trim());
    if (empty) storage?.removeItem(key); else storage?.setItem(key, JSON.stringify(draft));
  } catch { /* private mode or full storage: the draft just does not survive a refresh */ }
}

/**
 * The error toast is skipped only when the form that sent the request was still on screen when the answer arrived (it shows the error itself).
 * `inline` is decided by that same form instance, not by the open tab: a tab switched and switched back in between remounts the form, so the toast shows.
 * Success and every other toast stay.
 */
export function communityToastMessage(message: string, inline: boolean, saved: string): string {
  return message && message !== saved && inline ? "" : message;
}

/** True when a successful request published exactly this announcement text: a remounted card clears it so it is not published twice. */
export function isSentAnnouncement(payload: Readonly<Record<string, unknown>>, title: string, text: string): boolean {
  return payload.action === "announcement.publish" && !!title.trim() && payload.title === title.trim() && payload.message === text.trim();
}

/**
 * After a successful publish, removes the stored announcement draft only while it still holds exactly the published text.
 * Text typed during the send (or a newer draft from a remounted card) stays. Returns true when it was removed.
 */
export function clearSentAnnouncementDraft(storage: DraftStorage | null | undefined, eventId: string, userId: string, payload: Readonly<Record<string, unknown>>): boolean {
  const stored = readAnnouncementDraft(storage, eventId, userId);
  if (!isSentAnnouncement(payload, stored.title, stored.text)) return false;
  saveDraft(storage, announcementDraftKey(eventId, userId), null);
  return true;
}

/** Same rule for a team answer: the stored draft goes away only while it still holds exactly the saved answer. */
export function clearSentAnswerDraft(storage: DraftStorage | null | undefined, eventId: string, questionId: string, userId: string, answer: string): boolean {
  const stored = readAnswerDraft(storage, eventId, questionId, userId);
  if (!stored || !stored.answer.trim() || stored.answer.trim() !== answer.trim()) return false;
  saveDraft(storage, answerDraftKey(eventId, questionId, userId), null);
  return true;
}

/** Question whose open answer draft was just saved with exactly this text (the same rule for a remounted Perguntas panel), or "". */
export function sentAnswerQuestion(payload: Readonly<Record<string, unknown>>, drafts: Readonly<Record<string, { answer: string }>>): string {
  if (payload.action !== "question.answer" || typeof payload.id !== "string" || typeof payload.answer !== "string") return "";
  const draft = drafts[payload.id];
  return draft && draft.answer.trim() && draft.answer.trim() === payload.answer ? payload.id : "";
}
