"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowUp, CalendarDays, CalendarPlus, Flag, Info, ListChecks, Search, X } from "lucide-react";
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { AssistantOrb } from "./AssistantMark";
import { ToolCard } from "./EventCards";
import { PlanCard } from "./PlanCard";
import { ProposalCard } from "./ProposalCard";
import styles from "./Assistant.module.css";
import { MESSAGE_MAX, SEARCH_MAX, type Ask, type AssistantState, type Item } from "./conversation";
import { useAssistant } from "./useAssistant";

const examples = [
  { text: "O que tem na fila para este fim de semana?", icon: CalendarDays },
  { text: "Importe eventos novos e já avalie", icon: CalendarPlus },
  { text: "Abre as denúncias de eventos", icon: Flag },
];
/** An error stays small, in the conversation: the header does not repeat it. */
const stateText: Record<AssistantState, string> = {
  idle: "Assistente da administração", listening: "Ouvindo", thinking: "Pensando", working: "Trabalhando no seu pedido", speaking: "Falando", confirming: "Esperando você confirmar", error: "Assistente da administração",
};

/** iOS keeps fixed elements behind the virtual keyboard: the window stays in the part of the screen that is still visible. */
function useKeyboard(active: boolean): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({});
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) { setStyle({}); return; }
    const update = () => {
      const hidden = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      setStyle(hidden > 0 ? { "--keyboard": `${hidden}px`, "--viewport": `${Math.round(viewport.height)}px` } as CSSProperties : {});
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => { viewport.removeEventListener("resize", update); viewport.removeEventListener("scroll", update); };
  }, [active]);
  return style;
}

/** `voice` is the place of the microphone button (PR 6). Typing always stays available next to it. `draft` survives closing the window. */
function Composer({ field, draft, busy, onAsk, voice }: { field: RefObject<HTMLTextAreaElement | null>; draft: RefObject<string>; busy: boolean; onAsk: (ask: Ask) => void; voice?: ReactNode }) {
  const ids = useId();
  const [text, setText] = useState(() => draft.current);
  const [searching, setSearching] = useState(false);
  const ready = Boolean(text.trim()) && !busy;

  useEffect(() => {
    draft.current = text;
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
  }, [draft, field, text]);

  const send = () => {
    const value = text.trim();
    if (!value || busy) return;
    onAsk(searching ? { kind: "tool", label: `Buscar "${value}"`, tool: "search_events", params: { name: value.slice(0, SEARCH_MAX) } } : { kind: "talk", text: value });
    setText("");
    setSearching(false);
  };
  const submit = (event: FormEvent) => { event.preventDefault(); send(); };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  const toggleSearch = () => { setSearching(value => !value); setText(value => value.slice(0, SEARCH_MAX)); field.current?.focus(); };
  const chip = "em-chip min-w-0 justify-center gap-1 px-1.5 text-[13px] [&>svg]:shrink-0 min-[380px]:gap-1.5 min-[380px]:px-2 aria-disabled:opacity-55 sm:px-4";

  return <div className={cn("space-y-2.5", styles.composer)}>
    <div role="group" aria-label="Atalhos, sem usar a IA" className="grid grid-cols-3 gap-2 sm:flex">
      <button type="button" aria-disabled={busy} onClick={() => onAsk({ kind: "tool", label: "Ver eventos pendentes", tool: "list_pending" })} className={chip}><ListChecks aria-hidden="true" className="h-4 w-4 text-brand" />Pendentes</button>
      <button type="button" aria-pressed={searching} onClick={toggleSearch} className={chip}><Search aria-hidden="true" className={cn("h-4 w-4", !searching && "text-brand")} />Buscar</button>
      <button type="button" aria-disabled={busy} onClick={() => onAsk({ kind: "tool", label: "Ver denúncias pendentes", tool: "count_pending_reports" })} className={chip}><Flag aria-hidden="true" className="h-4 w-4 text-brand" />Denúncias</button>
    </div>
    <form onSubmit={submit} className={styles.field}>
      {voice}
      <label htmlFor={`${ids}-text`} className="sr-only">{searching ? "Nome do evento" : "Mensagem para a Mira"}</label>
      <textarea ref={field} id={`${ids}-text`} rows={1} value={text} onChange={event => setText(event.target.value)} onKeyDown={onKeyDown} maxLength={searching ? SEARCH_MAX : MESSAGE_MAX} enterKeyHint={searching ? "search" : "send"} placeholder={searching ? "Nome do evento" : "Escreva para a Mira"} />
      <Button type="submit" variant="cta" size="icon" aria-disabled={!ready} aria-label={searching ? "Buscar evento" : "Enviar"} className="aria-disabled:bg-muted aria-disabled:border-transparent aria-disabled:text-muted-foreground aria-disabled:shadow-none">{searching ? <Search aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}</Button>
    </form>
  </div>;
}

/** Small and quiet: the admin only needs to know that it can be asked again. */
function ErrorLine({ item, busy, onAsk }: { item: Extract<Item, { kind: "error" }>; busy: boolean; onAsk: (ask: Ask) => void }) {
  const { text, retry } = item;
  return <div className="flex max-w-[95%] items-start gap-2 text-[13px] leading-5 text-muted-foreground">
    <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
    <div className="min-w-0">
      <p className="break-words">{text}</p>
      {retry && <button type="button" aria-disabled={busy} onClick={() => onAsk(retry)} className="inline-flex min-h-11 items-center rounded-full font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Tentar de novo</button>}
    </div>
  </div>;
}

const STAGGER = { lines: 6, ms: 45 };
const arrival = (delay: number) => ({ className: styles.item, style: { "--delay": `${delay}ms` } as CSSProperties });

/** Before the first message: what Mira does, and three requests to start with. */
function Welcome({ onAsk }: { onAsk: (ask: Ask) => void }) {
  return <div className="mx-auto max-w-[600px]">
    <div {...arrival(60)}>
      <h3 className="text-balance text-center text-2xl font-bold leading-tight tracking-[-0.035em] sm:text-[28px]">O que você quer resolver?</h3>
      <p className="mx-auto mt-2 max-w-md text-balance text-center text-sm leading-6 text-muted-foreground">Eu consulto a fila, os eventos e as denúncias. Para importar, avaliar com IA, aprovar ou pedir correção, eu preparo e você confirma.</p>
    </div>
    <div role="group" aria-label="Exemplos de pedido" className="mt-6 grid gap-2.5 sm:grid-cols-3">
      {examples.map(({ text, icon: Icon }, index) => <div key={text} {...arrival(120 + index * STAGGER.ms)}>
        <button type="button" onClick={() => onAsk({ kind: "talk", text })} className={cn("em-surface flex h-full min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm font-medium leading-5 sm:flex-col sm:items-start sm:p-4", styles.tappable)}>
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-brand"><Icon className="h-[18px] w-[18px]" /></span>{text}
        </button>
      </div>)}
    </div>
  </div>;
}

/** Mounted each time the window opens, so a conversation that goes on opens where it stopped. */
function Conversation({ items, thinking, compact, onAsk, onNavigate, onConfirm, onDismiss, onGoOn }: { items: readonly Item[]; thinking: boolean; compact: boolean; onAsk: (ask: Ask) => void; onNavigate: (href: string) => void; onConfirm: (id: number) => void; onDismiss: (id: number, status: "cancelled" | "expired") => void; onGoOn: (id: number, choice: "accept" | "leave") => void }) {
  const end = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  /** Lines that were already here arrive one after the other; a new line arrives at once. */
  const [kept] = useState(items.length);

  const total = items.length;
  const endsInList = !thinking && items.at(-1)?.kind === "tool";
  const lastQuestion = items.findLast(item => item.kind === "admin")?.id;
  const last = items.at(-1);
  /** A plan grows while it runs, and its end brings the summary and the button: the end stays on the screen. */
  const grown = last?.kind === "plan" ? `${last.progress.lines.length} ${last.progress.running} ${Boolean(last.progress.offer)}` : "";
  // A list from a button is read from its first line; everything else ends with the answer, so the end is shown.
  useEffect(() => {
    if (!total) return;
    const smooth = shown.current && window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    shown.current = true;
    (endsInList ? question : end).current?.scrollIntoView({ block: endsInList ? "start" : "end", behavior: smooth ? "smooth" : "auto" });
  }, [compact, endsInList, grown, thinking, total]);

  return <>
    <div role="log" aria-label="Conversa com a Mira" className="space-y-3.5">
      {items.map((item, index) => <div key={item.id} ref={item.id === lastQuestion ? question : undefined} className="scroll-mt-4">
        <div {...arrival(index < kept ? Math.max(0, index - (kept - STAGGER.lines)) * STAGGER.ms : 0)}>
          {item.kind === "admin" && <p className={cn(styles.bubble, styles.mine)}><span className="sr-only">Você: </span>{item.text}</p>}
          {item.kind === "mira" && <p className={cn(styles.bubble, styles.hers)}><span className="sr-only">Mira: </span>{item.text}</p>}
          {item.kind === "tool" && <ToolCard message={item.message} onAsk={onAsk} onNavigate={onNavigate} busy={thinking} />}
          {item.kind === "proposal" && <ProposalCard item={item} onConfirm={onConfirm} onDismiss={onDismiss} />}
          {item.kind === "plan" && <PlanCard item={item} onGoOn={onGoOn} onNavigate={onNavigate} />}
          {item.kind === "error" && <ErrorLine item={item} busy={thinking} onAsk={onAsk} />}
        </div>
      </div>)}
      {thinking && <div {...arrival(0)}><p className={cn(styles.bubble, styles.hers, "flex items-center gap-2.5 text-sm text-muted-foreground")}><span aria-hidden="true" className={styles.dots}><i /><i /><i /></span>Pensando…</p></div>}
    </div>
    <div ref={end} />
  </>;
}

type Props = { open: boolean; onClose: () => void; onNavigate: (href: string) => void; returnFocus: () => void };

/**
 * Mira in text: a window over the page, in the middle of it on larger screens and almost the whole screen on phones.
 * Every string from the server is rendered as text. The conversation outlives this window (kept.ts) and ends when the tab reloads.
 */
export default function AssistantPanel({ open, onClose, onNavigate, returnFocus }: Props) {
  const phone = useMediaQuery("(max-width: 767px)");
  const field = useRef<HTMLTextAreaElement>(null);
  const content = useRef<HTMLDivElement>(null);
  /** A tap outside closes the window: what was being typed is still there when it opens again. */
  const draft = useRef("");
  const isOpen = useRef(open);
  useEffect(() => { isOpen.current = open; }, [open]);
  // An answer that arrives after the window was closed does not take the admin to another page.
  const { items, thinking, state, ask, confirm, dismiss, goOn, recover } = useAssistant(useCallback((href: string) => { if (isOpen.current) onNavigate(href); }, [onNavigate]));
  const keyboard = useKeyboard(open && phone);
  const send = useCallback((request: Ask) => { void ask(request); }, [ask]);
  useEffect(() => { void recover(); }, [recover]);
  const decide = useCallback((id: number, choice: "accept" | "leave") => { void goOn(id, choice); }, [goOn]);
  const accept = useCallback((id: number) => { void confirm(id); }, [confirm]);

  const empty = items.length === 0;
  const hero = empty && !("--keyboard" in keyboard);

  return <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
    <DialogPortal>
      <DialogOverlay className={styles.backdrop} />
      <DialogPrimitive.Content
        ref={content}
        tabIndex={-1}
        aria-modal
        style={keyboard}
        className={styles.panel}
        // On a phone the focus goes to the window, so that the keyboard does not cover it at once.
        onOpenAutoFocus={event => { event.preventDefault(); (phone ? content.current : field.current)?.focus(); }}
        onCloseAutoFocus={event => { event.preventDefault(); returnFocus(); }}
      >
        <header data-hero={hero} className={styles.header}>
          <AssistantOrb state={state} />
          <div className="min-w-0">
            <DialogTitle className="text-lg font-bold leading-tight tracking-[-0.02em]">Mira</DialogTitle>
            <DialogDescription className="text-[13px] leading-5">{stateText[state]}</DialogDescription>
          </div>
          <DialogClose className={styles.close}><X aria-hidden="true" className="h-5 w-5" /><span className="sr-only">Fechar</span></DialogClose>
        </header>

        <div className={styles.thread}>
          {empty && <Welcome onAsk={send} />}
          <Conversation items={items} thinking={thinking} compact={phone} onAsk={send} onNavigate={onNavigate} onConfirm={accept} onDismiss={dismiss} onGoOn={decide} />
        </div>

        <Composer field={field} draft={draft} busy={thinking} onAsk={send} />
      </DialogPrimitive.Content>
    </DialogPortal>
  </Dialog>;
}
