"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Archive, CheckCircle2, Megaphone } from "lucide-react";
import type { CommunityAnnouncement, CommunityEventSnapshot } from "@/types/community";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { announcementDraftKey, clearSentAnnouncementDraft, isSentAnnouncement, orderedAnnouncements, readAnnouncementDraft, saveDraft, timeAgo } from "@/lib/community/livePage";
import { ConfirmAction } from "./ConfirmAction";
import { CommunityInlineError, draftStorage } from "./CommunityQuestionsPanel";
import { useCommunityInteractions } from "./CommunityUI";
import { useMountedCheck, type CommunityAct, type CommunitySaved } from "./CommunityResource";

const TITLE_LIMIT = 160;
const MESSAGE_LIMIT = 1000;
const fullDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" });

export type CommunityAnnouncementsProps = {
  data: CommunityEventSnapshot;
  busy: boolean;
  act: CommunityAct;
  userId?: string;
  /** Last message from the community resource; the 3-per-hour limit text comes from the server through it. */
  message?: string;
  /** Last successful request: clears the card when this same text was published by an earlier instance of it. */
  saved?: CommunitySaved | null;
};

export function CommunityAnnouncements({ data, busy, act, userId, message, saved }: CommunityAnnouncementsProps) {
  const manage = data.permissions.manage;
  const list = orderedAnnouncements(data.announcements);
  const now = Date.now();
  return <div className="space-y-4">
    {manage && <PublishCard eventId={data.event.id} userId={userId} busy={busy} message={message} saved={saved} onPublish={(title, text, inline) => act({ action: "announcement.publish", title, message: text }, { inline })} />}
    {list.length ? <ul className="space-y-3">{list.map(announcement => <li key={announcement.id}><AnnouncementCard announcement={announcement} now={now} manage={manage} busy={busy} onArchive={() => act({ action: "announcement.archive", id: announcement.id })} /></li>)}</ul>
      : <div role="status" className="flex flex-col items-center gap-2 rounded-[22px] border border-dashed border-border bg-card p-6 text-center shadow-sm">
        <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-brand"><Megaphone className="size-5" /></span>
        <p className="font-semibold">Nenhum aviso por enquanto</p>
        <p className="max-w-sm text-sm leading-6 text-muted-foreground">{manage ? "Publique aqui mudanças de horário, entrada ou orientações para quem está no evento." : "Quando a organização publicar um aviso, ele aparece aqui. Confira também a programação e as perguntas."}</p>
      </div>}
  </div>;
}

function AnnouncementCard({ announcement, now, manage, busy, onArchive }: { announcement: CommunityAnnouncement; now: number; manage: boolean; busy: boolean; onArchive: () => Promise<boolean> }) {
  const date = new Date(announcement.createdAt);
  const valid = !Number.isNaN(date.getTime());
  return <article className={cn("space-y-2 rounded-[22px] border p-4 shadow-sm", announcement.archived ? "border-dashed border-border bg-muted/40" : "border-border bg-card")}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", announcement.archived ? "bg-muted text-muted-foreground" : "bg-primary/10 text-brand")}>
        {announcement.archived ? <Archive aria-hidden="true" className="size-3.5" /> : <Megaphone aria-hidden="true" className="size-3.5" />}
        {announcement.archived ? "Arquivado" : "Aviso oficial"}
      </span>
      {valid && <time dateTime={announcement.createdAt} title={fullDate.format(date)} className="ml-auto text-xs text-muted-foreground">{timeAgo(announcement.createdAt, now)}<span className="sr-only">, {fullDate.format(date)}</span></time>}
    </div>
    <h3 className={cn("break-words font-semibold leading-snug", announcement.archived && "text-muted-foreground")}>{announcement.title}</h3>
    <p className={cn("whitespace-pre-wrap break-words text-sm leading-6", announcement.archived && "text-muted-foreground")}>{announcement.message}</p>
    {manage && !announcement.archived && <div className="pt-1"><ConfirmAction busy={busy} title="Arquivar comunicado?" description="Arquivar este comunicado? Ele deixará de aparecer para os participantes." label="Arquivar comunicado" onConfirm={onArchive} /></div>}
  </article>;
}

function PublishCard({ eventId, userId, busy, message, saved, onPublish }: { eventId: string; userId?: string; busy: boolean; message?: string; saved?: CommunitySaved | null; onPublish: (title: string, message: string, inline: () => boolean) => Promise<boolean> }) {
  const id = useId();
  const online = useCommunityInteractions();
  const mounted = useMountedCheck();
  // Drafts are per user: without a signed-in id nothing is read or stored.
  const draftKey = userId ? announcementDraftKey(eventId, userId) : "";
  // The panel only mounts after the client fetch, so reading the draft here never mismatches a server render.
  const [title, setTitle] = useState(() => userId ? readAnnouncementDraft(draftStorage(), eventId, userId).title : "");
  const [text, setText] = useState(() => userId ? readAnnouncementDraft(draftStorage(), eventId, userId).text : "");
  useEffect(() => { if (draftKey) saveDraft(draftStorage(), draftKey, { title, text }); }, [draftKey, title, text]);
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<"idle" | "sent" | "failed">("idle");
  const lock = useRef(false);
  // What is on screen right now, read when the answer arrives (the fields stay editable while sending).
  const latest = useRef({ title, text });
  useEffect(() => { latest.current = { title, text }; }, [title, text]);
  // Rule for every success (this card, or a new card after a tab switch): only exactly the published text is cleared, on screen and in the stored draft.
  const seenSaved = useRef(saved?.seq ?? 0);
  useEffect(() => {
    if (!saved || saved.seq <= seenSaved.current) return;
    seenSaved.current = saved.seq;
    if (!isSentAnnouncement(saved.payload, title, text)) return;
    if (userId) clearSentAnnouncementDraft(draftStorage(), eventId, userId, saved.payload);
    setTitle(""); setText(""); setState("sent");
  }, [saved, title, text, eventId, userId]);
  const ready = !!title.trim() && !!text.trim();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Ref lock on top of the resource guard: two fast taps never publish twice.
    if (lock.current || !ready || busy || !online) return;
    lock.current = true; setPending(true); setState("idle");
    const sent = { action: "announcement.publish", title: title.trim(), message: text.trim() };
    try {
      if (await onPublish(sent.title, sent.message, mounted)) {
        // Text typed during the send, or a newer draft from a remounted card, is kept: only the published text goes away.
        if (userId) clearSentAnnouncementDraft(draftStorage(), eventId, userId, sent);
        if (mounted() && isSentAnnouncement(sent, latest.current.title, latest.current.text)) { setTitle(""); setText(""); }
        setState("sent");
      }
      else setState("failed");
    } finally { lock.current = false; setPending(false); }
  }
  const edit = (apply: () => void) => { apply(); if (state === "sent") setState("idle"); };
  return <section aria-labelledby={`${id}-title`} className="rounded-[22px] border border-border bg-card p-4 shadow-sm sm:p-5">
    <header className="flex items-start gap-3">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-brand"><Megaphone className="size-5" /></span>
      <div className="min-w-0 pt-0.5"><h2 id={`${id}-title`} className="text-base font-bold leading-tight tracking-[-0.01em]">Publicar aviso</h2><p id={`${id}-help`} className="mt-0.5 text-xs leading-5 text-muted-foreground">Os participantes podem ser notificados. Limite de 3 avisos por hora.</p></div>
    </header>
    <form onSubmit={event => void submit(event)} className="mt-4 space-y-3" aria-describedby={`${id}-help`}>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">Título</label>
        <Input id={`${id}-name`} value={title} maxLength={TITLE_LIMIT} required onChange={event => edit(() => setTitle(event.target.value))} placeholder="Ex.: Mudança na entrada do evento" className="h-11 rounded-2xl text-base sm:text-sm" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-text`} className="text-sm font-medium">Orientação para os participantes</label>
        <Textarea id={`${id}-text`} value={text} maxLength={MESSAGE_LIMIT} required onChange={event => edit(() => setText(event.target.value))} placeholder="Ex.: A entrada agora é pelo portão 3, na Av. Pedro Álvares Cabral." aria-describedby={`${id}-count`} className="min-h-24 resize-y rounded-2xl text-base sm:text-sm" />
        <p id={`${id}-count`} className="text-right text-xs tabular-nums text-muted-foreground">{text.length}/{MESSAGE_LIMIT}</p>
      </div>
      <Button type="submit" variant="cta" size="lg" disabled={busy || !online || pending || !ready} className="w-full sm:w-auto">{pending ? "Publicando..." : "Publicar aviso"}</Button>
      {state === "sent" && <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-foreground"><CheckCircle2 aria-hidden="true" className="size-4 text-brand" />Aviso publicado</p>}
      {state === "failed" && <CommunityInlineError message={message} fallback="Não foi possível publicar. Seu texto continua aqui; tente de novo." />}
    </form>
  </section>;
}
