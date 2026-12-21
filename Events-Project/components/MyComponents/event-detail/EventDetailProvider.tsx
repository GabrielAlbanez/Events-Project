"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/** Places of the event page filled by EventPublicActions, which owns the saved, share and registration state. */
export type EventSlotName = "hero" | "compact" | "people";
type Slots = Partial<Record<EventSlotName, HTMLElement | null>>;
type EventDetailContext = { slots: Slots; register: (name: EventSlotName, element: HTMLElement | null) => void };

const Context = createContext<EventDetailContext | null>(null);

/**
 * Wraps the event page only. Drawers, modals and the admin review render EventPublicActions without it, so
 * `useEventDetail()` is null there and those screens keep their own look.
 */
export function EventDetailProvider({ children }: { children: ReactNode }) {
  const [slots, setSlots] = useState<Slots>({});
  const register = useCallback((name: EventSlotName, element: HTMLElement | null) => setSlots(current => current[name] === element ? current : { ...current, [name]: element }), []);
  const value = useMemo(() => ({ slots, register }), [slots, register]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useEventDetail = (): EventDetailContext | null => useContext(Context);

/** Empty box that EventPublicActions fills through a portal; give it a minimum size where a late arrival would move the page. */
export function EventSlot({ name, className }: { name: EventSlotName; className?: string }) {
  const register = useEventDetail()?.register;
  const ref = useCallback((element: HTMLDivElement | null) => register?.(name, element), [register, name]);
  return <div ref={ref} data-event-slot={name} className={className} />;
}
