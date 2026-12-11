"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, MessageCircleQuestion, MessageSquareReply, Pencil, Star } from "lucide-react";
import type { CommunityEventSnapshot, CommunityQuestion } from "@/types/community";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { answerDraftKey, isAnswered, isNewQuestion, participantQuestions, questionCounts, questionVisitKey, readAnswerDraft, readQuestionVisit, saveDraft, clearSentAnswerDraft, saveQuestionVisit, sentAnswerQuestion, teamQuestions, timeAgo, type QuestionFilter } from "@/lib/community/livePage";
import { COMMUNITY_SAVED_MESSAGE, useMountedCheck, type CommunityAct, type CommunitySaved } from "./CommunityResource";
import { useCommunityInteractions } from "./CommunityUI";

const LIMIT = 1000;
type Draft = { answer: string; highlighted: boolean; first: boolean };
export type CommunityQuestionsProps = {
  data: CommunityEventSnapshot;
  busy: boolean;
  act: CommunityAct;
  userId?: string;
  /** Last error from the community resource, shown next to the action that failed. */
  message?: string;
  /** Last successful request: closes an answer draft that an earlier instance of this panel already saved. */
  saved?: CommunitySaved | null;
  filter?: QuestionFilter;
  onFilterChange?: (filter: QuestionFilter) => void;
};

export function CommunityInlineError({ message, fallback }: { message?: string; fallback: string }) {
  const text = message && message !== COMMUNITY_SAVED_MESSAGE ? message : fallback;
  return <div role="alert" className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/[0.06] p-3 text-sm text-destructive"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><p className="min-w-0 break-words">{text}</p></div>;
}

function Badge({ tone = "brand", children }: { tone?: "brand" | "cta" | "muted"; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", tone === "cta" ? "bg-cta text-cta-foreground" : tone === "muted" ? "bg-muted text-foreground" : "bg-primary/10 text-brand")}>{children}</span>;
}

/** "Nova" badge baseline: the previous visit to Perguntas on this device, captured once per opening so badges do not vanish mid-visit. */
function visitStorage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}
/** Tab-scoped storage for unsent drafts (announcement and answers); null on the server or when the browser blocks it. */
export function draftStorage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; }
}
function useQuestionVisit(eventId: string, userId: string | undefined, enabled: boolean): number {
  const key = questionVisitKey(eventId, userId ?? "anonymous");
  const [since] = useState(() => readQuestionVisit(visitStorage(), key, Date.now()));
  useEffect(() => { if (enabled && userId) saveQuestionVisit(visitStorage(), key, Date.now()); }, [enabled, key, userId]);
  return since;
}

export function CommunityQuestions({ data, busy, act, userId, message, saved, filter: filterProp, onFilterChange }: CommunityQuestionsProps) {
  const online = useCommunityInteractions();
  const mounted = useMountedCheck();
  const team = data.permissions.team || data.permissions.manage;
  const counts = questionCounts(data.questions);
  const [localFilter, setLocalFilter] = useState<QuestionFilter>(() => filterProp ?? (counts.pending > 0 ? "pending" : "answered"));
  const filter = filterProp ?? localFilter;
  const setFilter = (next: QuestionFilter) => { setLocalFilter(next); onFilterChange?.(next); };
  // Answers being typed come back after a refresh (one sessionStorage key per question and user); the panel mounts only after the client fetch.
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => {
    if (!team || !userId) return {};
    const restored: Record<string, Draft> = {};
    for (const question of data.questions) {
      const draft = readAnswerDraft(draftStorage(), data.event.id, question.id, userId);
      if (draft) restored[question.id] = { ...draft, first: !isAnswered(question) };
    }
    return restored;
  });
  const storeDraft = (id: string, draft: Draft | null) => { if (userId) saveDraft(draftStorage(), answerDraftKey(data.event.id, id, userId), draft && { answer: draft.answer, highlighted: draft.highlighted }); };
  const changeDraft = (id: string, next: Draft) => { setDrafts(current => ({ ...current, [id]: next })); storeDraft(id, next); };
  const [pendingAction, setPendingAction] = useState("");
  const [failed, setFailed] = useState("");
  const since = useQuestionVisit(data.event.id, userId, team);
  const now = Date.now();

  async function run(key: string, payload: Record<string, unknown>): Promise<boolean> {
    if (busy || !online || pendingAction) return false;
    setPendingAction(key); setFailed("");
    try {
      const ok = await act(payload, { inline: mounted });
      if (!ok) setFailed(key);
      return ok;
    } finally { setPendingAction(""); }
  }
  const startEdit = (question: CommunityQuestion) => setDrafts(current => ({ ...current, [question.id]: { answer: question.answer, highlighted: question.highlighted, first: !isAnswered(question) } }));
  const cancelEdit = (id: string) => { setDrafts(current => { const next = { ...current }; delete next[id]; return next; }); storeDraft(id, null); if (failed === `save:${id}`) setFailed(""); };
  const eventId = data.event.id;
  // After a successful save, close the answer and drop its stored draft only while both still hold exactly the saved text.
  // An answer typed further during the send (or a newer draft of a remounted panel) stays open and stored.
  const closeIfSent = (id: string, answer: string) => {
    if (userId) clearSentAnswerDraft(draftStorage(), eventId, id, userId, answer);
    setDrafts(current => { if (current[id]?.answer.trim() !== answer.trim()) return current; const next = { ...current }; delete next[id]; return next; });
    setFailed(current => current === `save:${id}` ? "" : current);
  };
  // Same rule for a panel remounted by a tab switch before the answer.
  const seenSaved = useRef(saved?.seq ?? 0);
  useEffect(() => {
    if (!saved || saved.seq <= seenSaved.current) return;
    seenSaved.current = saved.seq;
    const id = sentAnswerQuestion(saved.payload, drafts);
    if (!id) return;
    if (userId) clearSentAnswerDraft(draftStorage(), eventId, id, userId, String(saved.payload.answer));
    setDrafts(current => { if (current[id]?.answer.trim() !== saved.payload.answer) return current; const next = { ...current }; delete next[id]; return next; });
    setFailed(current => current === `save:${id}` ? "" : current);
  }, [saved, drafts, eventId, userId]);
  async function save(event: FormEvent<HTMLFormElement>, question: CommunityQuestion) {
    event.preventDefault();
    const draft = drafts[question.id];
    if (!draft || !draft.answer.trim()) return;
    // Editing keeps the current highlight; the first answer uses the checkbox.
    const answer = draft.answer.trim();
    if (await run(`save:${question.id}`, { action: "question.answer", id: question.id, answer, highlighted: draft.first ? draft.highlighted : question.highlighted })) closeIfSent(question.id, answer);
  }
  const toggleHighlight = (question: CommunityQuestion) => void run(`highlight:${question.id}`, { action: "question.answer", id: question.id, answer: question.answer, highlighted: !question.highlighted });

  const editing = new Set(Object.keys(drafts));
  const list = team ? teamQuestions(data.questions, filter, editing) : participantQuestions(data.questions);
  const disabled = busy || !online || !!pendingAction;

  return <div className="space-y-4">
    {!team && data.permissions.authenticated && <AskCard busy={busy} online={online} pending={pendingAction === "ask"} failed={failed === "ask"} message={message} onAsk={text => run("ask", { action: "question.ask", text })} />}
    {team && <div role="group" aria-label="Filtrar perguntas" className="grid grid-cols-2 gap-1 rounded-full border border-border bg-card p-1 shadow-sm">
      {([["pending", `Sem resposta (${counts.pending})`], ["answered", `Respondidas (${counts.answered})`]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={cn("min-h-11 rounded-full px-3 text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", filter === value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>{label}</button>)}
    </div>}
    {!data.questions.length ? <Empty icon={MessageCircleQuestion}>{team ? "Ainda não há perguntas. Elas aparecem aqui assim que alguém perguntar." : "A conversa começa com sua primeira pergunta."}</Empty>
      : !list.length ? (filter === "pending" ? <Empty icon={CheckCircle2} title="Tudo respondido">Novas perguntas aparecem aqui.</Empty> : <Empty icon={MessageCircleQuestion}>Nenhuma pergunta respondida ainda.</Empty>)
      : <ul className="space-y-3">{list.map(question => {
        const draft = drafts[question.id];
        const answered = isAnswered(question);
        return <li key={question.id}><article className="space-y-3 rounded-[22px] border border-border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {team && isNewQuestion(question, since) && <Badge tone="cta">Nova</Badge>}
              {question.highlighted && <Badge><Star aria-hidden="true" className="size-3.5 fill-current" />Em destaque</Badge>}
              {!team && question.mine && <Badge tone="muted">{answered ? "Sua pergunta · Respondida" : "Sua pergunta · Aguardando resposta"}</Badge>}
            </div>
            {question.createdAt && <time dateTime={question.createdAt} className="ml-auto text-xs text-muted-foreground">{timeAgo(question.createdAt, now)}</time>}
          </div>
          <h3 className="whitespace-pre-wrap break-words font-semibold leading-snug">{question.text}</h3>
          {answered && !draft && <div className="flex gap-2.5 rounded-2xl bg-primary/5 p-3"><MessageSquareReply aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" /><div className="min-w-0"><p className="text-xs font-semibold text-brand">Resposta da organização</p><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{question.answer}</p></div></div>}
          {!answered && !team && <p className="text-sm text-muted-foreground">Aguardando resposta do organizador.</p>}
          {team && (draft ? <AnswerForm question={question} draft={draft} disabled={disabled} saving={pendingAction === `save:${question.id}`} failed={failed === `save:${question.id}`} message={message} onChange={next => changeDraft(question.id, next)} onCancel={() => cancelEdit(question.id)} onSubmit={event => void save(event, question)} />
            : <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={answered ? "outline" : "default"} disabled={!online} onClick={() => startEdit(question)}><Pencil aria-hidden="true" />{answered ? "Editar resposta" : "Responder"}</Button>
              {answered && <Button type="button" size="sm" variant="outline" aria-pressed={question.highlighted} disabled={disabled} onClick={() => toggleHighlight(question)}><Star aria-hidden="true" className={cn(question.highlighted && "fill-current text-brand")} />{pendingAction === `highlight:${question.id}` ? "Salvando..." : question.highlighted ? "Tirar destaque" : "Destacar"}</Button>}
            </div>)}
          {team && !draft && failed === `highlight:${question.id}` && <CommunityInlineError message={message} fallback="Não foi possível mudar o destaque. Tente de novo." />}
        </article></li>;
      })}</ul>}
  </div>;
}

function Empty({ icon: Icon, title, children }: { icon: typeof Star; title?: string; children: ReactNode }) {
  return <div role="status" className="flex flex-col items-center gap-2 rounded-[22px] border border-dashed border-border bg-card p-6 text-center shadow-sm">
    <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-brand"><Icon className="size-5" /></span>
    {title && <p className="font-semibold">{title}</p>}
    <p className="max-w-sm text-sm leading-6 text-muted-foreground">{children}</p>
  </div>;
}

function AnswerForm({ question, draft, disabled, saving, failed, message, onChange, onCancel, onSubmit }: { question: CommunityQuestion; draft: Draft; disabled: boolean; saving: boolean; failed: boolean; message?: string; onChange: (draft: Draft) => void; onCancel: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const id = useId();
  return <form onSubmit={onSubmit} className="space-y-3">
    <label htmlFor={`${id}-answer`} className="sr-only">{draft.first ? "Sua resposta" : "Editar resposta"} para: {question.text}</label>
    <Textarea id={`${id}-answer`} autoFocus value={draft.answer} maxLength={LIMIT} required onChange={event => onChange({ ...draft, answer: event.target.value })} placeholder="Escreva a resposta da organização" aria-describedby={`${id}-count`} className="min-h-24 resize-y rounded-2xl text-base sm:text-sm" />
    {draft.first && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.highlighted} onChange={event => onChange({ ...draft, highlighted: event.target.checked })} className="size-4 accent-primary" />Destacar como dúvida frequente</label>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span id={`${id}-count`} className="text-xs tabular-nums text-muted-foreground">{draft.answer.length}/{LIMIT}</span>
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onCancel}>Cancelar</Button>
        <Button type="submit" size="sm" disabled={disabled || !draft.answer.trim()}>{saving ? "Salvando..." : "Salvar"}</Button>
      </div>
    </div>
    {failed && <CommunityInlineError message={message} fallback="Não foi possível salvar. Sua resposta continua aqui; tente de novo." />}
  </form>;
}

function AskCard({ busy, online, pending, failed, message, onAsk }: { busy: boolean; online: boolean; pending: boolean; failed: boolean; message?: string; onAsk: (text: string) => Promise<boolean> }) {
  const id = useId();
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (!value || pending) return;
    setSent(false);
    // Text typed while sending stays; only the sent question is cleared.
    if (await onAsk(value)) { setText(current => current.trim() === value ? "" : current); setSent(true); }
  }
  return <section aria-labelledby={`${id}-title`} className="rounded-[22px] border border-border bg-card p-4 shadow-sm sm:p-5">
    <header className="flex items-start gap-3">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-brand"><MessageCircleQuestion className="size-5" /></span>
      <div className="min-w-0 pt-0.5"><h2 id={`${id}-title`} className="text-base font-bold leading-tight tracking-[-0.01em]">Pergunte à organização</h2><p className="mt-0.5 text-xs leading-5 text-muted-foreground">As respostas ficam visíveis para todos os participantes.</p></div>
    </header>
    <form onSubmit={event => void submit(event)} className="mt-4 space-y-2">
      <label htmlFor={`${id}-text`} className="sr-only">Sua dúvida</label>
      <Textarea id={`${id}-text`} value={text} maxLength={LIMIT} onChange={event => { setText(event.target.value); setSent(false); }} placeholder="Ex.: Onde fica a entrada acessível?" aria-describedby={`${id}-note`} className="min-h-24 resize-none rounded-2xl text-base sm:text-sm" />
      <p id={`${id}-note`} className="flex items-center justify-between gap-3 text-xs text-muted-foreground"><span>Não escreva dados pessoais</span><span className="tabular-nums">{text.length}/{LIMIT}</span></p>
      <Button type="submit" variant="cta" size="lg" disabled={busy || !online || pending || !text.trim()} className="w-full sm:w-auto">{pending ? "Enviando..." : "Enviar pergunta"}</Button>
      {sent && <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-foreground"><CheckCircle2 aria-hidden="true" className="size-4 text-brand" />Pergunta enviada</p>}
      {failed && <CommunityInlineError message={message} fallback="Não foi possível enviar. Seu texto continua aqui; tente de novo." />}
    </form>
  </section>;
}
