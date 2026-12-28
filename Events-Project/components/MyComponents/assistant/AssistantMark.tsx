import type { AssistantState } from "./conversation";
import { cn } from "@/lib/utils";

/**
 * Mira's face: a blue disc with a lime dot that looks up. Always decorative; the state is written next to it.
 * The animated orb (PR 8) replaces only this drawing and reads the same `data-state`.
 */
export function AssistantMark({ state = "idle", className }: { state?: AssistantState; className?: string }) {
  return <svg aria-hidden="true" data-state={state} viewBox="0 0 32 32" className={cn("h-8 w-8 shrink-0", className)}>
    <circle cx="16" cy="16" r="16" className="fill-primary" />
    <circle cx="19.5" cy="12.5" r="5.5" className="fill-cta" />
  </svg>;
}
