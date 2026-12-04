"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { CheckCircle2, Clock3, Loader2, MessageSquareQuote, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TESTIMONIAL_EVENT_MAX, TESTIMONIAL_QUOTE_MAX, TESTIMONIAL_QUOTE_MIN } from "@/lib/growth/marketing";
import type { MyTestimonial, TestimonialStatusValue } from "@/lib/services/testimonials";
import { cn } from "@/lib/utils";

type Loaded = { eligible: boolean; testimonial: MyTestimonial | null };
const ENDPOINT = "/api/organizer/testimonial";
const genericError = "Não foi possível concluir. Tente novamente.";

const STATUS: Record<TestimonialStatusValue, { label: string; text: string; icon: typeof Clock3; className: string }> = {
  PENDING: { label: "Em análise", text: "A equipe vai conferir antes de publicar.", icon: Clock3, className: "bg-amber-500/12 text-amber-800 dark:text-amber-200" },
  APPROVED: { label: "Publicado", text: "Seu depoimento aparece na página para organizadores.", icon: CheckCircle2, className: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-200" },
  REJECTED: { label: "Não publicado", text: "A equipe não aprovou este texto. Você pode editar e enviar de novo.", icon: XCircle, className: "bg-destructive/10 text-destructive" },
};

async function readMessage(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  return body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : genericError;
}

/**
 * Organizer testimonial for the sales page: written by the organizer, published only with explicit consent
 * and after the team approves it. Any edit goes back to review; withdrawing deletes it. Hidden when not eligible.
 */
export function TestimonialCard() {
  const ids = useId();
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(false);
  const [quote, setQuote] = useState("");
  const [eventName, setEventName] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const response = await fetch(ENDPOINT, { credentials: "same-origin", cache: "no-store", signal });
      // Not allowed here (e.g. an admin viewing as the organizer): the card simply stays hidden.
      if (response.status === 401 || response.status === 403) { setData({ eligible: false, testimonial: null }); return; }
      if (!response.ok) { setLoadError(await readMessage(response)); return; }
      const body = (await response.json()) as Loaded;
      setData(body);
      setQuote(body.testimonial?.quote ?? "");
      setEventName(body.testimonial?.eventName ?? "");
      setEditing(!body.testimonial);
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") return;
      setLoadError(genericError);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const length = quote.trim().length;
  const valid = length >= TESTIMONIAL_QUOTE_MIN && length <= TESTIMONIAL_QUOTE_MAX && consent;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError(""); setNotice("");
    if (!consent) { setError("Autorize a publicação para enviar."); return; }
    if (length < TESTIMONIAL_QUOTE_MIN) { setError(`Escreva pelo menos ${TESTIMONIAL_QUOTE_MIN} caracteres.`); return; }
    setBusy("save");
    try {
      const response = await fetch(ENDPOINT, {
        method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quote: quote.trim(), ...(eventName.trim() ? { eventName: eventName.trim() } : {}), consent: true }),
      });
      if (!response.ok) { setError(await readMessage(response)); return; }
      const body = (await response.json()) as { testimonial: MyTestimonial };
      setData((current) => ({ eligible: current?.eligible ?? true, testimonial: body.testimonial }));
      setEditing(false); setConsent(false);
      setNotice("Depoimento enviado para a análise da equipe.");
    } catch {
      setError(genericError);
    } finally {
      setBusy(null);
    }
  };

  const withdraw = async () => {
    if (busy) return;
    setError(""); setNotice("");
    setBusy("delete");
    try {
      const response = await fetch(ENDPOINT, { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" } });
      if (!response.ok) { setError(await readMessage(response)); return; }
      setData((current) => ({ eligible: current?.eligible ?? true, testimonial: null }));
      setQuote(""); setEventName(""); setConsent(false); setConfirmDelete(false); setEditing(true);
      setNotice("Depoimento removido. Ele não aparece mais em nenhuma página.");
    } catch {
      setError(genericError);
    } finally {
      setBusy(null);
    }
  };

  if (loadError) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border bg-card px-5 py-3 text-sm">
        <p className="text-muted-foreground">Não foi possível carregar seu depoimento. {loadError}</p>
        <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">Tentar novamente</button>
      </div>
    );
  }
  if (!data || !data.eligible) return null;

  const current = data.testimonial;
  const status = current ? STATUS[current.status] : null;
  return (
    <section aria-labelledby={`${ids}-title`} className="rounded-[22px] border bg-card p-5 shadow-[var(--em-shadow-card)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-brand"><MessageSquareQuote className="size-5" aria-hidden="true" /></span>
          <div className="min-w-0">
            <h2 id={`${ids}-title`} className="text-xl font-semibold">Conte como foi usar o EventMap</h2>
            <p className="mt-1 text-sm text-muted-foreground">Seu depoimento pode aparecer na página para organizadores, com seu nome e foto de perfil, depois da aprovação da equipe.</p>
          </div>
        </div>
        {status && <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold", status.className)}><status.icon className="size-3.5" aria-hidden="true" />{status.label}</span>}
      </div>

      <p role="status" aria-live="polite" className={cn("text-sm", notice ? "mt-4 text-emerald-700 dark:text-emerald-300" : "sr-only")}>{notice}</p>

      {current && !editing ? (
        <div className="mt-4 space-y-3">
          <blockquote className="whitespace-pre-wrap break-words rounded-2xl border bg-muted/30 p-4 text-[15px] leading-7">“{current.quote}”</blockquote>
          {current.eventName && <p className="text-sm text-muted-foreground">Evento: {current.eventName}</p>}
          {status && <p className="text-sm text-muted-foreground">{status.text}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            {confirmDelete ? (
              <>
                <p className="self-center text-sm text-muted-foreground sm:mr-auto">Remover o depoimento e retirar a autorização?</p>
                <Button type="button" variant="outline" className="min-h-11" disabled={busy === "delete"} onClick={() => setConfirmDelete(false)}>Manter</Button>
                <Button type="button" variant="destructive" className="min-h-11" disabled={busy === "delete"} onClick={() => void withdraw()}>{busy === "delete" ? <><Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Removendo...</> : "Remover depoimento"}</Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirmDelete(true)}>Retirar autorização</Button>
                <Button type="button" variant="cta" className="min-h-11" onClick={() => { setEditing(true); setNotice(""); setError(""); }}>Editar</Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)} noValidate>
          <div className="space-y-1.5">
            <label htmlFor={`${ids}-quote`} className="text-sm font-medium">Seu depoimento</label>
            <Textarea id={`${ids}-quote`} value={quote} maxLength={TESTIMONIAL_QUOTE_MAX} onChange={(event) => setQuote(event.target.value)} aria-describedby={`${ids}-quote-count`} placeholder="Ex.: Publiquei meu evento em minutos e o check-in na porta ficou muito mais rápido." className="min-h-28" />
            <p id={`${ids}-quote-count`} className={cn("text-xs", length > 0 && length < TESTIMONIAL_QUOTE_MIN ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>{length}/{TESTIMONIAL_QUOTE_MAX} caracteres · mínimo {TESTIMONIAL_QUOTE_MIN}</p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${ids}-event`} className="text-sm font-medium">Evento ou produtora <span className="font-normal text-muted-foreground">(opcional)</span></label>
            <Input id={`${ids}-event`} value={eventName} maxLength={TESTIMONIAL_EVENT_MAX} onChange={(event) => setEventName(event.target.value)} placeholder="Ex.: Festival de Inverno" />
          </div>
          <div className="flex items-start gap-3 rounded-2xl border bg-muted/30 p-4">
            <input id={`${ids}-consent`} type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
            <label htmlFor={`${ids}-consent`} className="cursor-pointer text-sm leading-6">Autorizo o EventMap a publicar este depoimento com meu nome e foto de perfil na página para organizadores. Posso retirar a autorização quando quiser.</label>
          </div>
          {current && <p className="text-xs text-muted-foreground">Ao salvar, o depoimento volta para a análise da equipe antes de aparecer de novo.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {current && <Button type="button" variant="outline" className="min-h-11" disabled={busy === "save"} onClick={() => { setEditing(false); setQuote(current.quote); setEventName(current.eventName ?? ""); setConsent(false); setError(""); }}>Cancelar</Button>}
            <Button type="submit" variant="cta" className="min-h-11" disabled={busy === "save" || !valid} aria-disabled={!valid || undefined}>{busy === "save" ? <><Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Enviando...</> : "Enviar para análise"}</Button>
          </div>
        </form>
      )}
    </section>
  );
}
