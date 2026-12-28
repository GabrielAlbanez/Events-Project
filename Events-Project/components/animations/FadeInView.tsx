"use client";

import type { ReactNode } from "react";
import { LazyMotion, m, useReducedMotion } from "framer-motion";
import { animationConfig, loadAnimationFeatures } from "./config";

export type FadeInViewProps = { children: ReactNode; className?: string; delay?: number; disabled?: boolean; stationary?: boolean; duration?: number; distance?: number };

/** Keep SSR content fully visible; animate a subtle entrance only after hydration. */
export function FadeInView({ children, className, delay = 0, disabled = false, stationary = false, duration = animationConfig.duration, distance: offset = animationConfig.entranceDistance }: FadeInViewProps) {
  const reduced = useReducedMotion();
  const enabled = reduced === false && !disabled;
  const distance = enabled && !stationary ? offset : 0;
  const opacity = enabled ? [animationConfig.stationaryOpacity, 1] : 1;
  return <LazyMotion features={loadAnimationFeatures} strict><m.div className={className} initial={false} style={{ opacity: 1 }} whileInView={{ opacity, y: [distance, 0] }} viewport={{ once: true, amount: 0.15 }} transition={{ duration: enabled ? duration : 0, ease: animationConfig.ease, delay: enabled ? Math.min(Math.max(delay, 0), animationConfig.staggerLimit) : 0 }}>{children}</m.div></LazyMotion>;
}
