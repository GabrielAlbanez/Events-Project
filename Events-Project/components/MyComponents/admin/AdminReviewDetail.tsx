"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { AlertTriangle, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Flag, Globe, ImageOff, Maximize2, MapPin, Tag, Ticket, Trash2, UserRound } from "lucide-react";
import { EventArtwork } from "@/components/MyComponents/EventArtwork";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EventStatusBadge } from "@/components/ui/status-badge";
import { importedBadge } from "@/lib/aiEvents/sources";
import { effectiveStatus, formatPrice, formatSchedule, organizerOf, relativeStart, reviewProblems, safeHref } from "@/lib/adminReviewQueue";
import { cn } from "@/lib/utils";
import type { Evento } from "@/types";
import type { TriageRecordItem } from "@/types/triage";
import { reviewEase, reviewSpring, statusAccent } from "./adminReviewTheme";
import { AiReviewSteps, AiViewfinder } from "./AdminAiReview";
import { TriagePanel } from "./AdminTriageBadge";
import { AdminTriageTimeline } from "./AdminTriageTimeline";

const EventPublicActions = dynamic(() => import("@/components/MyComponents/EventPublicActions"), { ssr: false, loading: () => <p role="status" className="text-sm text-muted-foreground">Carregando...</p> });

export type AiReviewProgress = { items: TriageRecordItem[]; done: number; total: number };

export type AdminReviewDetailProps = {
  event: Evento;
  now: Date;
  position: number;
  total: number;
  busy: boolean;
  /** Set while the AI review of this event is in progress. */
  aiReview: AiReviewProgress | null;
  error: string;
  /** Set only after the server confirmed the decision on this event. */
  success: { label: string; nextName: string | null } | null;
  onStep: (direction: -1 | 1) => void;
  onPublish: (event: Evento) => void;
  onRequestCorrection: (event: Evento) => void;
  onDelete: (event: Evento) => void;
};

const sectionTitle = "text-xs font-semibold uppercase tracking-wider text-muted-foreground";

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return <div className="flex gap-3 py-2.5"><span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground" aria-hidden="true">{icon}</span><div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm font-medium">{children}</dd></div></div>;
}

/** Small cover next to the title (the target of the row-to-panel flight); opens the full artwork in a dialog. */
function Cover({ event, scanning }: { event: Evento; scanning: boolean }) {
  const [open, setOpen] = useState(false);
  const source = safeHref(event.banner);
  const box = "relative block h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-muted ring-1 ring-black/5 dark:ring-white/10 sm:h-[72px] sm:w-[108px]";
  const fallback = <span className="flex h-full w-full items-center justify-center text-muted-foreground"><ImageOff className="h-5 w-5" aria-hidden="true" /><span className="sr-only">Sem imagem de capa</span></span>;
  if (!source) return <span data-review-hero={event.id} className={box}>{fallback}{scanning && <AiViewfinder />}</span>;
  return <>
    <button type="button" data-review-hero={event.id} onClick={() => setOpen(true)} aria-label={`Ampliar a capa de ${event.nome}`} className={cn(box, "group/cover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
      <img src={source} alt="" decoding="async" className="h-full w-full object-cover" />
      <span aria-hidden="true" className="absolute bottom-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity duration-150 group-hover/cover:opacity-100 group-focus-visible/cover:opacity-100 motion-reduce:transition-none"><Maximize2 className="h-3 w-3" /></span>
      {scanning && <AiViewfinder />}
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="z-[120] max-w-[calc(100vw-2rem)] gap-3 rounded-2xl p-3 pt-12 sm:max-w-3xl">
        <DialogTitle className="sr-only">Capa de {event.nome}</DialogTitle>
        <DialogDescription className="sr-only">Imagem de capa em tamanho maior.</DialogDescription>
        <EventArtwork src={source} alt={`Capa de ${event.nome}`} className="aspect-video w-full rounded-xl bg-muted" />
      </DialogContent>
    </Dialog>
  </>;
}

/** Order follows the decision: what it is, what to check, the facts, the text, then the images. */
function ReviewBody({ event, now, aiReview }: { event: Evento; now: Date; aiReview: AiReviewProgress | null }) {
  const [showParticipantActions, setShowParticipantActions] = useState(false);
  const status = effectiveStatus(event);
  const problems = reviewProblems(event, now);
  const when = relativeStart(event, now);
  const sourceUrl = safeHref(event.aiImport?.sourceUrl);
  const ticketUrl = safeHref(event.linkParaCompra);
  const ambient = event.banner?.trim() || "";
  const gallery = Array.from(new Set((event.carrossel ?? []).filter(image => image && image !== event.banner))).flatMap(image => { const href = safeHref(image); return href ? [href] : []; });
  const verifiedAt = event.aiImport?.sourceVerifiedAt ? new Date(event.aiImport.sourceVerifiedAt) : null;
  const extras = [["Classificação", event.ageRating], ["Acessibilidade", event.accessibilityInfo], ["Participação", event.participationInfo]] as const;

  return <div className={cn(statusAccent[status], "relative isolate")}>
    {/* Ambient tint: a blurred copy of the artwork (no canvas, so remote images are safe) over the status color. */}
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-44 overflow-hidden bg-[hsl(var(--status)/0.1)] [mask-image:linear-gradient(to_bottom,black_30%,transparent)]">
      {ambient && <img src={ambient} alt="" decoding="async" className="h-full w-full scale-125 object-cover opacity-35 blur-3xl dark:opacity-30" />}
    </div>
    <div className="space-y-5 p-4">
      <header className="flex items-start gap-3 pr-10 lg:pr-0">
        <Cover event={event} scanning={Boolean(aiReview)} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <EventStatusBadge status={status} />
          <h2 data-review-heading={event.id} tabIndex={-1} className="break-words text-xl font-semibold leading-tight tracking-tight focus:outline-none sm:text-2xl">{event.nome}</h2>
          {(when || event.aiImport) && <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
            {when && <span className={cn(status !== "PENDING" ? "" : when.tone === "soon" ? "font-semibold text-amber-800 dark:text-amber-300" : when.tone === "past" ? "font-medium text-destructive" : when.tone === "live" ? "font-semibold text-emerald-800 dark:text-emerald-300" : "")}>{when.tone === "past" ? "A data do evento já passou" : when.tone === "live" ? "Acontecendo agora" : `Começa ${when.label}`}</span>}
            {event.aiImport && <span className="inline-flex items-center gap-1"><Globe className="h-3.5 w-3.5" aria-hidden="true" />{importedBadge(event.aiImport.sourceUrl)}</span>}
          </p>}
        </div>
      </header>

      <section aria-labelledby={`review-checks-${event.id}`} className="space-y-3">
        <h3 id={`review-checks-${event.id}`} className={sectionTitle}>Conferência dos dados</h3>
        {aiReview && <AiReviewSteps items={aiReview.items} done={aiReview.done} total={aiReview.total} />}
        {event.reviewNote && <div className="border-l-[3px] border-amber-500 pl-3"><h4 className="text-xs font-semibold text-amber-900 dark:text-amber-300">Correção pedida ao promotor</h4><p className="mt-1 whitespace-pre-wrap break-words text-sm">{event.reviewNote}</p></div>}
        {problems.length ? <ul className="space-y-1.5 rounded-2xl border border-amber-600/20 bg-amber-500/[0.07] p-3">{problems.map(problem => <li key={problem.id} className="flex items-start gap-2 text-sm font-medium text-amber-900 dark:text-amber-300"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{problem.label}</li>)}</ul> : <p className="flex items-center gap-2 text-sm font-medium text-emerald-800 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />Nenhuma lacuna encontrada</p>}
        {event.triage && <TriagePanel triage={event.triage} eventId={event.id} />}
        <AdminTriageTimeline key={event.id} eventId={event.id} revision={`${status}|${event.triage?.createdAt ?? ""}`} />
      </section>

      <dl className="grid divide-y divide-border border-y border-border">
        <Fact icon={<CalendarDays className="h-4 w-4" />} label="Quando">{formatSchedule(event)}{event.endTime ? ` às ${event.endTime}` : ""}</Fact>
        <Fact icon={<MapPin className="h-4 w-4" />} label="Local">{event.endereco || "Não informado"}</Fact>
        <Fact icon={<UserRound className="h-4 w-4" />} label="Organização">{event.user ? <Link href={`/promotores/${event.user.id}`} className="text-brand underline-offset-4 hover:underline">{organizerOf(event)}</Link> : organizerOf(event)}</Fact>
        <Fact icon={<Ticket className="h-4 w-4" />} label="Preço">{formatPrice(event)}{ticketUrl && <> · <a href={ticketUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline-offset-4 hover:underline">link de compra</a></>}</Fact>
        <Fact icon={<Tag className="h-4 w-4" />} label="Categoria">{event.category || "Não informada"}</Fact>
        {event.aiImport && <Fact icon={<ExternalLink className="h-4 w-4" />} label="Fonte da importação">{sourceUrl ? <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline-offset-4 hover:underline">Abrir página original</a> : "Link indisponível"}{verifiedAt && !Number.isNaN(verifiedAt.getTime()) ? ` · conferida em ${verifiedAt.toLocaleDateString("pt-BR")}` : ""}</Fact>}
      </dl>

      <section aria-labelledby={`review-description-${event.id}`}>
        <h3 id={`review-description-${event.id}`} className={sectionTitle}>Descrição</h3>
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6">{event.descricao || "Sem descrição."}</p>
      </section>

      {extras.some(([, value]) => value) && <dl className="space-y-2 text-sm">{extras.map(([label, value]) => value ? <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd></div> : null)}</dl>}

      {gallery.length > 0 && <section aria-labelledby={`review-gallery-${event.id}`}>
        <h3 id={`review-gallery-${event.id}`} className={sectionTitle}>Outras imagens</h3>
        <ul aria-label="Imagens do evento" className="mt-2 flex gap-2 overflow-x-auto pb-1">{gallery.map((image, index) => <li key={image} className="shrink-0"><a href={image} target="_blank" rel="noopener noreferrer" aria-label={`Abrir imagem ${index + 1} em nova aba`} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><img src={image} alt="" loading="lazy" className="h-14 w-20 rounded-lg bg-muted object-cover ring-1 ring-black/5 dark:ring-white/10" /></a></li>)}</ul>
      </section>}

      {event.validate && <section className="space-y-3">
        <Button asChild variant="outline" className="w-full"><Link href={`/eventos/${event.id}`}>Abrir página do evento<ExternalLink className="h-4 w-4" aria-hidden="true" /></Link></Button>
        <Button type="button" variant="ghost" className="w-full" aria-expanded={showParticipantActions} onClick={() => setShowParticipantActions(value => !value)}>{showParticipantActions ? "Ocultar ações de participante" : "Mostrar ações de participante"}</Button>
        {showParticipantActions && <EventPublicActions eventId={event.id} ticketUrl={event.linkParaCompra} stickyBar={false} />}
      </section>}
    </div>
  </div>;
}

export function AdminReviewDetail({ event, now, position, total, busy, aiReview, error, success, onStep, onPublish, onRequestCorrection, onDelete }: AdminReviewDetailProps) {
  const reduced = useReducedMotion();
  const scroller = useRef<HTMLDivElement>(null);
  const pending = effectiveStatus(event) === "PENDING";
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [event.id]);

  return <div className="relative flex h-full min-h-0 flex-col">
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
      <AnimatePresence initial={false} mode="popLayout">
        <m.div key={event.id} initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, transition: { duration: 0.14 } }} transition={{ duration: 0.26, ease: reviewEase }}>
          <ReviewBody event={event} now={now} aiReview={aiReview} />
        </m.div>
      </AnimatePresence>
    </div>

    {/* Decision bar: always in reach (bottom of the panel, above the safe area on phones), with the position in the list. */}
    <div className="sticky bottom-0 z-10 border-t border-border bg-card/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[var(--shadow-sheet)] backdrop-blur">
      {error && <p role="alert" className="mb-1 pt-1 text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon" aria-label="Evento anterior" disabled={total < 2} onClick={() => onStep(-1)}><ChevronUp className="h-4 w-4" aria-hidden="true" /></Button>
        <p className="min-w-12 text-center text-xs font-semibold tabular-nums text-muted-foreground"><span className="text-foreground">{position}</span> de {total}</p>
        <Button type="button" variant="ghost" size="icon" aria-label="Próximo evento" disabled={total < 2} onClick={() => onStep(1)}><ChevronDown className="h-4 w-4" aria-hidden="true" /></Button>
        {!pending && <p className="min-w-0 flex-1 truncate pl-1 text-sm text-muted-foreground">Sem decisão pendente.</p>}
        <Button type="button" variant="ghost" size="sm" className="ml-auto shrink-0 px-3 text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={busy} aria-label={`Excluir ${event.nome}`} title="Excluir evento" onClick={() => onDelete(event)}><Trash2 className="h-4 w-4" aria-hidden="true" /><span className="max-sm:sr-only" aria-hidden="true">Excluir</span></Button>
      </div>
      {pending && <div className="mt-1.5 flex items-center gap-2">
        <Button type="button" variant="cta" className="min-w-0 flex-1 font-semibold transition-transform active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none" disabled={busy} onClick={() => onPublish(event)}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{busy && !success ? "Publicando..." : "Publicar"}</Button>
        <Button type="button" variant="outline" className="min-w-0 flex-1 transition-transform active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none" disabled={busy} onClick={() => onRequestCorrection(event)}><Flag className="h-4 w-4" aria-hidden="true" />Pedir correção</Button>
      </div>}
    </div>

    <AnimatePresence>
      {success && <m.div data-review-success initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, transition: { duration: 0.16 } }} className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-card/85 p-6 text-center backdrop-blur-sm">
        <m.span initial={reduced ? false : { scale: 0.55, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={reviewSpring} className="flex size-16 items-center justify-center rounded-full bg-cta text-cta-foreground shadow-[0_12px_28px_-10px_hsl(var(--cta))]"><Check className="h-8 w-8" strokeWidth={2.75} aria-hidden="true" /></m.span>
        <p className="text-lg font-semibold tracking-tight">{success.label}</p>
        <p className="max-w-full truncate text-sm text-muted-foreground">{success.nextName ? `Próximo: ${success.nextName}` : "Último pendente desta lista"}</p>
      </m.div>}
    </AnimatePresence>
  </div>;
}
