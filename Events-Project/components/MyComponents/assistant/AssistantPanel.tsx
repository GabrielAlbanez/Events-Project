"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowUp, CircleAlert, Flag, ListChecks, RotateCcw, Search, X } from "lucide-react";
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { AssistantMark } from "./AssistantMark";
import { ToolCard } from "./EventCards";
import { ProposalCard } from "./ProposalCard";
import styles from "./Assistant.module.css";
import { MESSAGE_MAX, SEARCH_MAX, type Ask, type AssistantState } from "./conversation";
import { useAssistant } from "./useAssistant";

const examples = ["O que tem na fila para este fim de semana?", "Resume o primeiro evento da fila", "Abre as denúncias de eventos"];
const stateText: Record<AssistantState, string> = {
  idle: "Assistente da administração", listening: "Ouvindo", thinking: "Pensando", speaking: "Falando", confirming: "Esperando você confirmar", error: "Algo não deu certo",
};

/** iOS keeps fixed elements behind the virtual keyboard: the sheet rises above the hidden part of the screen. */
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

/** `voice` is the place of the microphone button (PR 6). Typing always stays available next to it. */
function Composer({ field, busy, onAsk, voice }: { field: RefObject<HTMLTextAreaElement | null>; busy: boolean; onAsk: (ask: Ask) => void; voice?: ReactNode }) {
  const ids = useId();
  const [text, setText] = useState("");
  const [searching, setSearching] = useState(false);
  const ready = Boolean(text.trim()) && !busy;

  useEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight + 2, 132)}px`;
  }, [field, text]);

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
  const chip = "em-chip min-w-0 justify-center gap-1.5 px-2 text-[13px] aria-disabled:opacity-55";

  return <div className={cn("shrink-0 space-y-2.5 border-t border-border bg-background", styles.composer)}>
    <div role="group" aria-label="Atalhos, sem usar a IA" className="grid grid-cols-3 gap-2">
      <button type="button" aria-disabled={busy} onClick={() => onAsk({ kind: "tool", label: "Ver eventos pendentes", tool: "list_pending" })} className={chip}><ListChecks aria-hidden="true" className="h-4 w-4 text-brand" />Pendentes</button>
      <button type="button" aria-pressed={searching} onClick={toggleSearch} className={chip}><Search aria-hidden="true" className={cn("h-4 w-4", !searching && "text-brand")} />Buscar</button>
      <button type="button" aria-disabled={busy} onClick={() => onAsk({ kind: "tool", label: "Ver denúncias pendentes", tool: "count_pending_reports" })} className={chip}><Flag aria-hidden="true" className="h-4 w-4 text-brand" />Denúncias</button>
    </div>
    <form onSubmit={submit} className="flex items-end gap-2">
      {voice}
      <label htmlFor={`${ids}-text`} className="sr-only">{searching ? "Nome do evento" : "Mensagem para a Mira"}</label>
      <textarea ref={field} id={`${ids}-text`} rows={1} value={text} onChange={event => setText(event.target.value)} onKeyDown={onKeyDown} maxLength={searching ? SEARCH_MAX : MESSAGE_MAX} enterKeyHint={searching ? "search" : "send"} placeholder={searching ? "Nome do evento" : "Escreva para a Mira"} className="em-field min-w-0 flex-1 resize-none leading-6 placeholder:text-muted-foreground" />
      <Button type="submit" size="icon" aria-disabled={!ready} aria-label={searching ? "Buscar evento" : "Enviar"} className="mb-0.5 aria-disabled:opacity-50">{searching ? <Search aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}</Button>
    </form>
  </div>;
}

type Props = { open: boolean; onClose: () => void; /** `covers`: the panel hides the page behind it. */ onNavigate: (href: string, covers: boolean) => void; returnFocus: () => void };

/**
 * Mira in text: a sheet over the page on phones, a side panel that leaves the page usable on larger screens.
 * Every string from the server is rendered as text. The conversation outlives this panel (kept.ts) and ends when the tab reloads.
 */
export default function AssistantPanel({ open, onClose, onNavigate, returnFocus }: Props) {
  const sheet = useMediaQuery("(max-width: 767px)");
  const field = useRef<HTMLTextAreaElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const isOpen = useRef(open);
  useEffect(() => { isOpen.current = open; }, [open]);
  const navigate = useCallback((href: string) => onNavigate(href, sheet), [onNavigate, sheet]);
  // An answer that arrives after the panel was closed does not take the admin to another page.
  const { items, thinking, state, ask, confirm, dismiss } = useAssistant(useCallback((href: string) => { if (isOpen.current) navigate(href); }, [navigate]));
  const keyboard = useKeyboard(open && sheet);
  const send = useCallback((request: Ask) => { void ask(request); }, [ask]);

  const total = items.length;
  const endsInList = !thinking && items.at(-1)?.kind === "tool";
  const lastQuestion = items.findLast(item => item.kind === "admin")?.id;
  // A list from a button is read from its first line; everything else ends with the answer, so the end is shown.
  const showLatest = useCallback(() => (endsInList ? question : end).current?.scrollIntoView({ block: endsInList ? "start" : "end" }), [endsInList]);
  useEffect(() => { showLatest(); }, [sheet, showLatest, thinking, total]);

  return <Dialog open={open} modal={sheet} onOpenChange={next => { if (!next) onClose(); }}>
    <DialogPortal>
      {sheet && <DialogOverlay className="bg-black/60" />}
      <DialogPrimitive.Content
        ref={content}
        tabIndex={-1}
        aria-modal={sheet || undefined}
        style={keyboard}
        className={styles.panel}
        // On a phone the focus goes to the panel, so that the keyboard does not cover it at once.
        // The lines are on the page only now: a conversation that goes on opens where it stopped.
        onOpenAutoFocus={event => { event.preventDefault(); (sheet ? content.current : field.current)?.focus(); showLatest(); }}
        onCloseAutoFocus={event => { event.preventDefault(); returnFocus(); }}
        // Beside the page, a click on the page is work, not a request to close.
        onInteractOutside={event => { if (!sheet) event.preventDefault(); }}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-border py-3 pl-4 pr-2">
          <AssistantMark state={state} className="h-10 w-10" />
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg font-bold leading-tight tracking-[-0.02em]">Mira</DialogTitle>
            <DialogDescription className="text-xs leading-5">{stateText[state]}</DialogDescription>
          </div>
          <DialogClose className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X aria-hidden="true" className="h-5 w-5" /><span className="sr-only">Fechar</span></DialogClose>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          {items.length === 0 && <div className="space-y-4">
            <div>
              <h3 className="text-xl font-bold leading-tight tracking-[-0.03em]">O que você quer resolver?</h3>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">Eu consulto a fila, os eventos e as denúncias. Para aprovar ou pedir correção, eu preparo e você confirma.</p>
            </div>
            <div role="group" aria-label="Exemplos de pedido" className="space-y-2">
              {examples.map(example => <button key={example} type="button" onClick={() => send({ kind: "talk", text: example })} className="em-tile flex min-h-12 w-full items-center px-4 py-2.5 text-left text-sm font-medium leading-5 hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{example}</button>)}
            </div>
          </div>}

          <div role="log" aria-label="Conversa com a Mira" className="space-y-3">
            {items.map(item => <div key={item.id} ref={item.id === lastQuestion ? question : undefined} className={cn("scroll-mt-4", styles.item)}>
              {item.kind === "admin" && <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-sm leading-6 text-primary-foreground"><span className="sr-only">Você: </span>{item.text}</p>}
              {item.kind === "mira" && <p className="max-w-[95%] whitespace-pre-wrap break-words text-[15px] leading-7"><span className="sr-only">Mira: </span>{item.text}</p>}
              {item.kind === "tool" && <ToolCard message={item.message} onAsk={send} onNavigate={navigate} busy={thinking} />}
              {item.kind === "proposal" && <ProposalCard item={item} onConfirm={id => void confirm(id)} onDismiss={dismiss} />}
              {item.kind === "error" && <div className="rounded-2xl border border-destructive/30 bg-destructive/[0.06] px-3.5 py-2.5 text-sm leading-6">
                <p className="flex items-start gap-2"><CircleAlert aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-destructive" /><span className="min-w-0 break-words">{item.text}</span></p>
                {item.retry && <button type="button" aria-disabled={thinking} onClick={() => { if (item.retry) send(item.retry); }} className="ml-6 inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><RotateCcw aria-hidden="true" className="h-4 w-4" />Tentar de novo</button>}
              </div>}
            </div>)}
            {thinking && <p className="flex items-center gap-2 text-sm text-muted-foreground"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary motion-safe:animate-pulse" />Pensando…</p>}
          </div>
          <div ref={end} />
        </div>

        <Composer field={field} busy={thinking} onAsk={send} />
      </DialogPrimitive.Content>
    </DialogPortal>
  </Dialog>;
}
