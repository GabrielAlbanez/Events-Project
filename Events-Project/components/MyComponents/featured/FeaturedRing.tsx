"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import styles from "./featured.module.css";

type FeaturedRingProps = {
  className?: string;
  /** Border thickness in px (default 2). */
  width?: number;
  /** Offsets the rotation so neighbouring cards do not spin in sync (seconds, applied as a negative delay). */
  phase?: number;
  /** Static ring (no rotation), e.g. where nothing may loop. */
  still?: boolean;
};

/**
 * Animated gradient border of a featured (paid highlight) card. Place it as a child of the card,
 * which must be `position: relative` and rounded (the ring inherits its border-radius); add
 * `featuredSurface` to the card for the glow. Decorative only: the card keeps its FeaturedBadge,
 * which carries the "Evento em destaque patrocinado" accessible name.
 * The rotation runs only while the card is on screen and never with prefers-reduced-motion (see featured.module.css).
 */
export function FeaturedRing({ className, width, phase = 0, still = false }: FeaturedRingProps) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    // Writes a data attribute instead of state: no re-render while scrolling.
    const observer = new IntersectionObserver(([entry]) => { node.dataset.inview = entry?.isIntersecting ? "true" : "false"; }, { rootMargin: "60px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const style = { ...(width ? { "--featured-ring-width": `${width}px` } : {}), ...(phase ? { "--featured-delay": `${-Math.abs(phase)}s` } : {}) } as CSSProperties;
  return <span ref={ref} aria-hidden="true" data-motion={still ? "off" : "on"} data-inview="false" className={cn(styles.ring, className)} style={style} />;
}
