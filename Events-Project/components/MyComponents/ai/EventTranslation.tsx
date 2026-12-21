"use client";

import { useEffect, useRef, useState } from "react";
import { Languages, Loader2 } from "lucide-react";
import type { EventTranslationText, TranslationLang } from "@/types/ai";
import { detailCard } from "@/components/MyComponents/event-detail/surface";

const languages: ReadonlyArray<{ id: TranslationLang; label: string; note: string; error: string }> = [
  { id: "en", label: "English", note: "Automatic translation. Check the original text in Portuguese before you go.", error: "Translation is not available right now." },
  { id: "es", label: "Español", note: "Traducción automática. Consulta el texto original en portugués antes de ir.", error: "La traducción no está disponible ahora." },
];
const isTranslation = (value: unknown): value is EventTranslationText => Boolean(value) && typeof (value as EventTranslationText).title === "string" && typeof (value as EventTranslationText).description === "string";

/** "English / Español": a translated copy below the original, only when asked. */
export function EventTranslation({ eventId }: { eventId: string }) {
  const [lang, setLang] = useState<TranslationLang | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [texts, setTexts] = useState<Partial<Record<TranslationLang, EventTranslationText>>>({});
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const choose = async (next: TranslationLang) => {
    controller.current?.abort();
    setState("idle");
    if (lang === next) { setLang(null); return; }
    setLang(next);
    if (texts[next]) return;
    const current = new AbortController();
    controller.current = current;
    setState("loading");
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/ai-translation?lang=${next}`, { signal: current.signal });
      const data = await response.json().catch(() => null) as { translation?: unknown } | null;
      if (current.signal.aborted) return;
      const translation = data?.translation;
      if (!isTranslation(translation)) { setState("error"); return; }
      setTexts(value => ({ ...value, [next]: translation }));
      setState("idle");
    } catch { if (!current.signal.aborted) setState("error"); }
  };
  const selected = languages.find(item => item.id === lang);
  const text = lang ? texts[lang] : undefined;
  return <div className="mb-4">
    <div role="group" aria-label="Traduzir / Translate" className="flex flex-wrap items-center gap-2">
      <Languages aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
      {languages.map(item => <button key={item.id} type="button" lang={item.id} aria-pressed={lang === item.id} onClick={() => void choose(item.id)} className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${lang === item.id ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:border-foreground/30"}`}>{lang === item.id && state === "loading" && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />}{item.label}</button>)}
    </div>
    <div aria-live="polite">
      {selected && state === "error" && <p lang={selected.id} className="mt-2 text-sm text-muted-foreground">{selected.error}</p>}
      {selected && text && <article lang={selected.id} className={`mt-3 ${detailCard}`}><h3 className="break-words text-lg font-semibold">{text.title}</h3><p className="mt-2 whitespace-pre-wrap break-words leading-7 text-muted-foreground">{text.description}</p><p className="mt-3 text-xs text-muted-foreground">{selected.note}</p></article>}
    </div>
  </div>;
}
