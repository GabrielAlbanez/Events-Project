"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Building2, MapPin, Search } from "lucide-react";
import type { Evento } from "@/types";
import { useGoogleMaps } from "@/components/MyComponents/GoogleMapsLoader";
import { fetchPlaceOptions, resolvePlaceOption, type PlaceOption, type SelectedPlace } from "@/components/MyComponents/PlaceAutocomplete";
import { locationSuggestions, type AgendaSuggestion } from "@/lib/locationSuggestions";
import styles from "./HeroDiscovery.module.css";

const GOOGLE_MIN_CHARS = 3;
const GOOGLE_LIMIT = 4;
const GOOGLE_DEBOUNCE_MS = 280;
const RESOLVE_ERROR = "Não foi possível usar esse lugar. Escolha outra sugestão ou busque pelo texto.";

type SuggestItem = { source: "agenda"; suggestion: AgendaSuggestion } | { source: "google"; option: PlaceOption };

export type LocationSuggestProps = {
  /** id of the input (the visible "Local ou cidade" label points to it). */
  id: string;
  value: string;
  /** Future published events: the agenda suggestions come only from them (no network). */
  events: Evento[];
  onValueChange: (text: string) => void;
  onPickAgenda: (suggestion: AgendaSuggestion) => void;
  /** Google prediction picked and resolved; `label` is the prediction text shown in the list. */
  onPickPlace: (place: SelectedPlace, label: string) => void;
};

const eventCount = (count: number) => `${count} ${count === 1 ? "evento" : "eventos"}`;

/**
 * Hero "Local ou cidade" combobox: agenda cities/places (instant) plus, only when the map is already enabled,
 * Google predictions. The list renders in the page flow as a row of the search grid, so it pushes content down
 * and never hides behind the mobile keyboard.
 */
export function LocationSuggest({ id, value, events, onValueChange, onPickAgenda, onPickPlace }: LocationSuggestProps) {
  const { isLoaded } = useGoogleMaps();
  const fieldRef = useRef<HTMLLabelElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestRef = useRef(0);
  const tokenRef = useRef<object | null>(null);
  const mountedRef = useRef(true);
  const typedRef = useRef(value);
  const pickedRef = useRef<string | null>(null);
  const agendaCountRef = useRef(0);
  const [googleOptions, setGoogleOptions] = useState<PlaceOption[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [resolving, setResolving] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [listMaxHeight, setListMaxHeight] = useState<number | undefined>(undefined);
  const generatedId = useId();
  const listId = `${generatedId}-list`;
  const agendaLabelId = `${generatedId}-agenda`;
  const googleLabelId = `${generatedId}-google`;
  const optionId = (index: number) => `${listId}-${index}`;

  const agenda = useMemo(() => locationSuggestions(events, value), [events, value]);
  const google = isLoaded && value.trim().length >= GOOGLE_MIN_CHARS ? googleOptions.slice(0, GOOGLE_LIMIT) : [];
  const items: SuggestItem[] = [
    ...agenda.map((suggestion): SuggestItem => ({ source: "agenda", suggestion })),
    ...google.map((option): SuggestItem => ({ source: "google", option })),
  ];
  const expanded = open && items.length > 0;
  const active = expanded && activeIndex < items.length ? activeIndex : -1;

  const clearTimer = () => { if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; } };
  const close = () => { setOpen(false); setActiveIndex(-1); };

  useEffect(() => { agendaCountRef.current = agenda.length; }, [agenda.length]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestRef.current += 1;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Map turned off: no pending Google work and no Google group.
  useEffect(() => {
    if (isLoaded) return;
    requestRef.current += 1;
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    setGoogleOptions([]);
    setResolving(false);
  }, [isLoaded]);

  // Text set from outside (a pick, the URL, the AI search): drop Google results typed for other text and close.
  useEffect(() => {
    if (value === typedRef.current) return;
    typedRef.current = value;
    requestRef.current += 1;
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    setGoogleOptions([]);
    setResolving(false);
    setOpen(false);
    setActiveIndex(-1);
  }, [value]);

  // Closing on an outside press (not on blur) keeps a tap on a suggestion safe from the iOS blur race.
  useEffect(() => {
    if (!expanded) return;
    const handlePress = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (fieldRef.current?.contains(target) || panelRef.current?.contains(target))) return;
      setOpen(false);
      setActiveIndex(-1);
    };
    document.addEventListener("pointerdown", handlePress);
    return () => document.removeEventListener("pointerdown", handlePress);
  }, [expanded]);

  // Keep the list within the area the on-screen keyboard leaves visible.
  useEffect(() => {
    if (!expanded) return;
    const viewport = window.visualViewport;
    let frame = 0;
    let first = true;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const list = listRef.current;
        if (!list) return;
        const visibleBottom = viewport ? viewport.height : window.innerHeight;
        const top = list.getBoundingClientRect().top - (viewport?.offsetTop ?? 0);
        if (first && visibleBottom - top < 176 && window.matchMedia("(pointer: coarse)").matches) {
          // The keyboard would cover the list: bring the field up (the scroll listener measures again).
          fieldRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
        }
        first = false;
        setListMaxHeight(Math.max(176, Math.min(320, Math.floor(visibleBottom - top - 12))));
      });
    };
    measure();
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    window.addEventListener("scroll", measure, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", measure);
      viewport?.removeEventListener("scroll", measure);
      window.removeEventListener("scroll", measure, { capture: true });
    };
  }, [expanded]);

  useEffect(() => {
    if (active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId]);

  const searchGoogle = async (query: string, request: number) => {
    try {
      const next = await fetchPlaceOptions(query, tokenRef, () => mountedRef.current && request === requestRef.current);
      if (!next) return;
      setGoogleOptions(next.slice(0, GOOGLE_LIMIT));
      // An option highlighted in the agenda group stays; one in the old Google group is gone.
      setActiveIndex(index => index >= agendaCountRef.current ? -1 : index);
    } catch {
      // Google unavailable: the agenda group alone is enough, no alert.
      if (mountedRef.current && request === requestRef.current) setGoogleOptions([]);
    }
  };

  const handleChange = (text: string) => {
    typedRef.current = text;
    onValueChange(text);
    clearTimer();
    const request = ++requestRef.current;
    setPickError(null);
    setResolving(false);
    setActiveIndex(-1);
    setOpen(true);
    const query = text.trim();
    if (!isLoaded || query.length < GOOGLE_MIN_CHARS) { setGoogleOptions([]); return; }
    timerRef.current = setTimeout(() => { timerRef.current = null; void searchGoogle(query, request); }, GOOGLE_DEBOUNCE_MS);
  };

  const pickGoogle = async (option: PlaceOption) => {
    if (resolving || !isLoaded) return;
    clearTimer();
    const request = ++requestRef.current;
    setResolving(true);
    setPickError(null);
    try {
      const place = await resolvePlaceOption(option);
      // fetchFields ends the billing session: the next search starts a new one.
      tokenRef.current = null;
      if (!mountedRef.current || request !== requestRef.current) return;
      pickedRef.current = option.label.trim();
      setGoogleOptions([]);
      close();
      onPickPlace(place, option.label);
    } catch {
      tokenRef.current = null;
      if (mountedRef.current && request === requestRef.current) setPickError(RESOLVE_ERROR);
    } finally {
      if (mountedRef.current && request === requestRef.current) setResolving(false);
    }
  };

  const pick = (item: SuggestItem) => {
    if (item.source === "google") { void pickGoogle(item.option); return; }
    clearTimer();
    requestRef.current += 1;
    pickedRef.current = item.suggestion.query.trim();
    setGoogleOptions([]);
    setPickError(null);
    setResolving(false);
    close();
    onPickAgenda(item.suggestion);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      // With a highlighted option Enter picks it; otherwise the form submits the free text.
      if (active >= 0) { event.preventDefault(); pick(items[active]); return; }
      close();
      return;
    }
    if (event.key === "Tab") { close(); return; }
    if (event.key === "Escape") {
      if (!expanded) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!items.length) return;
    event.preventDefault();
    const last = items.length - 1;
    if (!expanded) { setOpen(true); setActiveIndex(event.key === "ArrowDown" ? 0 : last); return; }
    if (event.key === "ArrowDown") setActiveIndex(active < 0 || active >= last ? 0 : active + 1);
    else setActiveIndex(active <= 0 ? last : active - 1);
  };

  const status = resolving ? "Confirmando lugar…" : expanded ? `${items.length} ${items.length === 1 ? "sugestão disponível" : "sugestões disponíveis"}.` : "";

  const renderOption = (item: SuggestItem, index: number) => {
    const selected = index === active;
    const Icon = item.source === "google" ? Search : item.suggestion.kind === "city" ? Building2 : MapPin;
    const label = item.source === "google" ? item.option.label : item.suggestion.label;
    const detail = item.source === "agenda" ? item.suggestion.detail : null;
    return <li
      key={item.source === "google" ? `g-${item.option.id}` : `a-${item.suggestion.kind}-${item.suggestion.label}-${item.suggestion.detail ?? ""}`}
      id={optionId(index)}
      role="option"
      aria-selected={selected}
      onClick={() => pick(item)}
      onPointerMove={event => { if (event.pointerType === "mouse" && index !== active) setActiveIndex(index); }}
      className={`flex min-h-11 cursor-pointer touch-manipulation items-center gap-3 rounded-xl px-3 py-2 text-sm leading-5 ${selected ? "bg-primary/10 ring-1 ring-inset ring-primary/30" : ""} ${resolving ? "opacity-60" : ""}`}
    >
      <Icon size={17} aria-hidden="true" className={`shrink-0 ${item.source === "google" ? "text-muted-foreground" : "text-brand"}`} />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium">{label}</span>
        {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
      </span>
      {item.source === "agenda" && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{eventCount(item.suggestion.count)}</span>}
    </li>;
  };

  const groupLabelClass = "px-3 pb-1 pt-2 text-xs font-semibold text-muted-foreground";

  return <>
    <label ref={fieldRef} htmlFor={id} className={`${styles.field} ${styles.fieldSide} scroll-mt-24`}>
      <MapPin size={19} aria-hidden="true" className={styles.sideIcon} />
      <span className={styles.fieldStack}>
        <span className={styles.fieldLabel}>Local ou cidade</span>
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          value={value}
          onChange={event => handleChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => { if (value.trim() !== pickedRef.current) setOpen(true); }}
          maxLength={100}
          placeholder="Onde você quer ir?"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
        />
      </span>
    </label>
    <div className={styles.suggest}>
      <p role="status" className="sr-only">{status}</p>
      <div
        ref={panelRef}
        hidden={!expanded}
        // Keeps focus (and the keyboard) on the input; a finger drag still scrolls the list.
        onMouseDown={event => event.preventDefault()}
        className={`${styles.suggestPanel} rounded-2xl border border-border bg-popover text-popover-foreground shadow-surface`}
      >
        <div ref={listRef} id={listId} role="listbox" aria-label="Sugestões de local" style={{ maxHeight: listMaxHeight }} className="max-h-80 overflow-y-auto overscroll-contain p-1.5">
          {expanded && agenda.length > 0 && <ul role="group" aria-labelledby={agendaLabelId} className="m-0 list-none p-0">
            <li role="presentation" id={agendaLabelId} className={groupLabelClass}>Na agenda</li>
            {items.map((item, index) => item.source === "agenda" ? renderOption(item, index) : null)}
          </ul>}
          {expanded && google.length > 0 && <ul role="group" aria-labelledby={googleLabelId} className="m-0 list-none p-0">
            <li role="presentation" id={googleLabelId} className={groupLabelClass}>Outros lugares (Google)</li>
            {items.map((item, index) => item.source === "google" ? renderOption(item, index) : null)}
          </ul>}
        </div>
        {expanded && google.length > 0 && <p className="px-4 pb-2 text-xs text-muted-foreground">Sugestões por <span translate="no">Google</span></p>}
        {pickError && <p role="alert" className="mx-1.5 mb-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{pickError}</p>}
      </div>
    </div>
  </>;
}
