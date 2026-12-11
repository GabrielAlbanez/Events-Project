const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = ts.transpileModule(fs.readFileSync("lib/community/livePage.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
new Function("require", "module", "exports", source)(require, mod, mod.exports);
const {
  liveState, liveLabel, timeAgo, questionCounts, teamQuestions, participantQuestions, orderedAnnouncements,
  NEW_QUESTION_WINDOW_MS, questionVisitKey, readQuestionVisit, saveQuestionVisit, isNewQuestion,
  announcementDraftKey, answerDraftKey, readAnnouncementDraft, readAnswerDraft, saveDraft, communityToastMessage, isSentAnnouncement, sentAnswerQuestion, clearSentAnnouncementDraft, clearSentAnswerDraft,
} = mod.exports;

// Status pill: offline wins over error, error wins over the socket state.
assert.equal(liveState(false, "boom", "live"), "offline");
assert.equal(liveState(true, "boom", "live"), "error");
assert.equal(liveState(true, "", "fallback"), "fallback");
assert.equal(liveLabel("live"), "Ao vivo");
assert.equal(liveLabel("fallback"), "Sem tempo real · atualiza sozinho");
assert.equal(liveLabel("offline"), "Sem rede");

const now = Date.parse("2026-12-10T22:00:00Z");
const ago = ms => new Date(now - ms).toISOString();
assert.equal(timeAgo(null, now), "");
assert.equal(timeAgo("not a date", now), "");
assert.equal(timeAgo(ago(3_000), now), "agora");
assert.equal(timeAgo(ago(-60_000), now), "agora", "clock skew never shows a negative time");
assert.equal(timeAgo(ago(27_000), now), "há 20 s");
assert.equal(timeAgo(ago(3 * 60_000), now), "há 3 min");
assert.equal(timeAgo(ago(2 * 3_600_000), now), "há 2 h");
assert.equal(timeAgo(ago(26 * 3_600_000), now), "há 1 dia");
assert.equal(timeAgo(ago(4 * 86_400_000), now), "há 4 dias");

const q = (id, minutes, extra = {}) => ({ id, text: id, answer: "", highlighted: false, createdAt: ago(minutes * 60_000), mine: false, ...extra });
const questions = [
  q("old-pending", 300),
  q("answered", 120, { answer: "Portão 2" }),
  q("new-pending", 5),
  q("blank-answer", 10, { answer: "   " }),
  q("mine", 60, { mine: true }),
  q("highlighted", 400, { answer: "Às 22h", highlighted: true }),
];
assert.deepEqual(questionCounts(questions), { pending: 4, answered: 2 }, "a blank answer still counts as pending");
assert.deepEqual(teamQuestions(questions, "pending").map(item => item.id), ["new-pending", "blank-answer", "mine", "old-pending"]);
assert.deepEqual(teamQuestions(questions, "answered").map(item => item.id), ["answered", "highlighted"]);
assert.deepEqual(teamQuestions(questions, "answered", new Set(["old-pending"])).map(item => item.id), ["answered", "old-pending", "highlighted"], "a question being edited stays visible");
assert.deepEqual(participantQuestions(questions).map(item => item.id), ["highlighted", "mine", "new-pending", "blank-answer", "answered", "old-pending"]);
assert.equal(questions[0].id, "old-pending", "sorting never mutates the snapshot");

const notices = [
  { id: "archived-new", title: "a", message: "a", createdAt: ago(1_000), archived: true },
  { id: "old", title: "b", message: "b", createdAt: ago(3_600_000), archived: false },
  { id: "new", title: "c", message: "c", createdAt: ago(60_000), archived: false },
];
assert.deepEqual(orderedAnnouncements(notices).map(item => item.id), ["new", "old", "archived-new"]);

// "Nova" badge: last visit per event and person on this device, 24 h fallback, never throws.
const store = new Map();
const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
const key = questionVisitKey("event-1", "user-1");
assert.equal(key, "eventmap:community-questions-seen:event-1:user-1");
assert.notEqual(key, questionVisitKey("event-1", "user-2"));
assert.equal(readQuestionVisit(storage, key, now), now - NEW_QUESTION_WINDOW_MS);
saveQuestionVisit(storage, key, now - 30 * 60_000);
assert.equal(readQuestionVisit(storage, key, now), now - 30 * 60_000);
store.set(key, "garbage");
assert.equal(readQuestionVisit(storage, key, now), now - NEW_QUESTION_WINDOW_MS);
store.set(key, String(now + 60_000));
assert.equal(readQuestionVisit(storage, key, now), now - NEW_QUESTION_WINDOW_MS, "a future timestamp is ignored");
const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
assert.equal(readQuestionVisit(blocked, key, now), now - NEW_QUESTION_WINDOW_MS);
assert.doesNotThrow(() => saveQuestionVisit(blocked, key, now));
assert.equal(readQuestionVisit(null, key, now), now - NEW_QUESTION_WINDOW_MS);
const since = now - 30 * 60_000;
assert.equal(isNewQuestion(q("new-pending", 5), since), true);
assert.equal(isNewQuestion(q("old-pending", 300), since), false);
assert.equal(isNewQuestion(q("answered", 5, { answer: "ok" }), since), false, "answered questions are never new");

// Drafts: survive a refresh per event/question, clear on success, never throw.
const drafts = new Map();
const session = { getItem: k => drafts.get(k) ?? null, setItem: (k, v) => drafts.set(k, v), removeItem: k => drafts.delete(k) };
// Keys carry the user: another organizer on the same browser never reads someone else's draft.
assert.equal(announcementDraftKey("event-1", "user-a"), "eventmap:announcement-draft:event-1:user-a");
assert.equal(answerDraftKey("event-1", "q-1", "user-a"), "eventmap:answer-draft:event-1:q-1:user-a");
assert.notEqual(answerDraftKey("event-1", "q-1", "user-a"), answerDraftKey("event-1", "q-2", "user-a"));
assert.notEqual(announcementDraftKey("event-1", "user-a"), announcementDraftKey("event-1", "user-b"));
assert.deepEqual(readAnnouncementDraft(session, "event-1", "user-a"), { title: "", text: "" });
saveDraft(session, announcementDraftKey("event-1", "user-a"), { title: "Portão B", text: "" });
assert.deepEqual(readAnnouncementDraft(session, "event-1", "user-a"), { title: "Portão B", text: "" });
assert.deepEqual(readAnnouncementDraft(session, "event-1", "user-b"), { title: "", text: "" }, "drafts are per user");
assert.deepEqual(readAnnouncementDraft(session, "event-2", "user-a"), { title: "", text: "" }, "drafts are per event");
saveDraft(session, announcementDraftKey("event-1", "user-a"), null);
assert.equal(drafts.has(announcementDraftKey("event-1", "user-a")), false, "success clears the draft");
saveDraft(session, announcementDraftKey("event-1", "user-a"), { title: "  ", text: "" });
assert.equal(drafts.has(announcementDraftKey("event-1", "user-a")), false, "blank drafts are not stored");
saveDraft(session, answerDraftKey("event-1", "q-1", "user-a"), { answer: "Pela rua lateral", highlighted: true });
assert.deepEqual(readAnswerDraft(session, "event-1", "q-1", "user-a"), { answer: "Pela rua lateral", highlighted: true });
assert.equal(readAnswerDraft(session, "event-1", "q-1", "user-b"), null, "answer drafts are per user");
assert.equal(readAnswerDraft(session, "event-1", "q-2", "user-a"), null);
drafts.set(answerDraftKey("event-1", "q-3", "user-a"), "{bad json");
assert.equal(readAnswerDraft(session, "event-1", "q-3", "user-a"), null);
drafts.set(announcementDraftKey("event-3", "user-a"), JSON.stringify({ title: 5, text: ["x"] }));
assert.deepEqual(readAnnouncementDraft(session, "event-3", "user-a"), { title: "", text: "" });
const blockedSession = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
assert.deepEqual(readAnnouncementDraft(blockedSession, "event-1", "user-a"), { title: "", text: "" });
assert.doesNotThrow(() => saveDraft(blockedSession, announcementDraftKey("event-1", "user-a"), { title: "a", text: "b" }));
assert.deepEqual(readAnnouncementDraft(null, "event-1", "user-a"), { title: "", text: "" });
// Toast: decided by the form instance that sent the request (inline = still mounted when the answer arrived), not by the open tab.
const SAVED = "Alteração salva.";
assert.equal(communityToastMessage("Limite de 3 avisos por hora.", true, SAVED), "", "the sending form is still on screen: error only inline");
assert.equal(communityToastMessage("Limite de 3 avisos por hora.", false, SAVED), "Limite de 3 avisos por hora.", "tab switched (and maybe back) before the answer: the toast shows");
assert.equal(communityToastMessage(SAVED, true, SAVED), SAVED, "success always toasts");
assert.equal(communityToastMessage("Falhou", false, SAVED), "Falhou", "other forms and reset panels (401/403/404) keep the toast");
assert.equal(communityToastMessage("", false, SAVED), "");
// A remounted card clears exactly the text that was published/saved, never a different draft.
const published = { action: "announcement.publish", title: "Portão B", message: "Entrada pelo portão B." };
assert.equal(isSentAnnouncement(published, " Portão B ", "Entrada pelo portão B.\n"), true);
assert.equal(isSentAnnouncement(published, "Portão C", "Entrada pelo portão B."), false);
assert.equal(isSentAnnouncement(published, "", ""), false);
assert.equal(isSentAnnouncement({ ...published, action: "question.ask" }, "Portão B", "Entrada pelo portão B."), false);
const answer = { action: "question.answer", id: "q-1", answer: "Pela rua lateral", highlighted: false };
assert.equal(sentAnswerQuestion(answer, { "q-1": { answer: "Pela rua lateral " } }), "q-1");
assert.equal(sentAnswerQuestion(answer, { "q-1": { answer: "Outra resposta" } }), "");
assert.equal(sentAnswerQuestion(answer, {}), "");
assert.equal(sentAnswerQuestion({ ...answer, action: "question.ask" }, { "q-1": { answer: "Pela rua lateral" } }), "");

// A success only removes the stored draft that still holds exactly the sent text (typing during the send, or a newer draft of a remounted card, stays).
saveDraft(session, announcementDraftKey("event-9", "user-a"), { title: "Portão B", text: "Entrada pelo portão B. E mais um detalhe" });
assert.equal(clearSentAnnouncementDraft(session, "event-9", "user-a", published), false);
assert.deepEqual(readAnnouncementDraft(session, "event-9", "user-a"), { title: "Portão B", text: "Entrada pelo portão B. E mais um detalhe" }, "newer draft kept");
saveDraft(session, announcementDraftKey("event-9", "user-a"), { title: "Portão B ", text: "Entrada pelo portão B." });
assert.equal(clearSentAnnouncementDraft(session, "event-9", "user-a", published), true);
assert.equal(drafts.has(announcementDraftKey("event-9", "user-a")), false, "sent draft removed");
assert.equal(clearSentAnnouncementDraft(null, "event-9", "user-a", published), false);
saveDraft(session, answerDraftKey("event-9", "q-1", "user-a"), { answer: "Pela rua lateral, ao lado do bar", highlighted: false });
assert.equal(clearSentAnswerDraft(session, "event-9", "q-1", "user-a", "Pela rua lateral"), false);
assert.equal(readAnswerDraft(session, "event-9", "q-1", "user-a").answer, "Pela rua lateral, ao lado do bar", "newer answer kept");
saveDraft(session, answerDraftKey("event-9", "q-1", "user-a"), { answer: "Pela rua lateral", highlighted: false });
assert.equal(clearSentAnswerDraft(session, "event-9", "q-1", "user-a", "Pela rua lateral"), true);
assert.equal(readAnswerDraft(session, "event-9", "q-1", "user-a"), null);
assert.equal(clearSentAnswerDraft(session, "event-9", "q-2", "user-a", "x"), false);

console.log("Live page helpers: PASS (status, time, question order, filters, notices order, new badge, per-user drafts, toast by sending form, success clears only what was sent)");
