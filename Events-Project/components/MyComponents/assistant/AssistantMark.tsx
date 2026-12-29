import type { AssistantState } from "./conversation";
import { cn } from "@/lib/utils";
import styles from "./Assistant.module.css";

const PIN = "M16 29C16 29 5 20.5 5 13a11 11 0 1 1 22 0C27 20.5 16 29 16 29Z";
/** A circle around the center of the pin, as a path: only the one-color version needs it. */
const hole = (r: number) => `M${16 - r} 13a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
/** Ring of 39.27 (2 x pi x 6.25) with four gaps of 2.5, at 12, 3, 6 and 9 o'clock. */
const GAPS = { strokeDasharray: "7.317 2.5", strokeDashoffset: -1.25 };

/**
 * Mira's logo: the pin of EventMap with a sight in it. Always decorative; the name and the state are written next to it.
 * button: whole ring, for small sizes. avatar: ring with gaps, so that a turn is visible. mono: one color, the sight is cut out.
 */
export function AssistantMark({ variant = "button", className }: { variant?: "button" | "avatar" | "mono"; className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 32 32" className={cn("h-7 w-7 shrink-0", className)}>
    {variant === "mono" ? <path d={`${PIN}${hole(7.25)}${hole(5.25)}${hole(2.75)}`} fill="currentColor" fillRule="evenodd" /> : <>
      <path d={PIN} className="fill-primary" />
      {variant === "avatar" && <circle data-radar cx="16" cy="13" r="2.75" fill="none" stroke="hsl(var(--cta))" vectorEffect="non-scaling-stroke" opacity="0" />}
      <circle data-ring cx="16" cy="13" r="6.25" fill="none" stroke="hsl(var(--primary-foreground))" strokeWidth="2" {...(variant === "avatar" && GAPS)} />
      <circle data-dot cx="16" cy="13" r="2.75" className="fill-cta" />
    </>}
  </svg>;
}

/** The logo alive, in the header of the window. The size comes from the header and every part reads data-state. */
export function AssistantOrb({ state }: { state: AssistantState }) {
  return <span aria-hidden="true" data-state={state === "working" ? "thinking" : state} className={styles.orb}><span className={styles.halo} /><AssistantMark variant="avatar" /></span>;
}
