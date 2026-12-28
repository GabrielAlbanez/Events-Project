import type { AssistantState } from "./conversation";
import { cn } from "@/lib/utils";
import styles from "./Assistant.module.css";

/** Mira's face: a blue disc with a lime dot that looks up. Always decorative; the state is written next to it. */
export function AssistantMark({ className }: { className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 32 32" className={cn("h-8 w-8 shrink-0", className)}>
    <circle cx="16" cy="16" r="16" className="fill-primary" />
    <circle data-dot cx="19.5" cy="12.5" r="5.5" className="fill-cta" />
  </svg>;
}

/** The mark alive, in the header of the window: it breathes while it waits and pulses while Mira thinks. The size comes from the header. */
export function AssistantOrb({ state }: { state: AssistantState }) {
  return <span aria-hidden="true" data-state={state} className={styles.orb}>
    <span className={styles.halo} /><span className={styles.ring} /><span className={styles.ring} />
    <AssistantMark />
  </span>;
}
