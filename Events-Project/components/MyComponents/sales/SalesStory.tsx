"use client";

import { useEffect, useRef, useState } from "react";
import { Highlight } from "@/components/ui/highlight";
import { cn } from "@/lib/utils";
import { SALES_STEPS } from "./salesData";
import { StoryVisual } from "./StoryVisuals";
import styles from "./Sales.module.css";

/**
 * Scroll-driven story of the six steps. On large screens the mockup stays pinned and changes with the step
 * crossing the middle of the screen; on phones each step carries its own mockup. Driven by IntersectionObserver
 * (no scroll listeners), so it also works inside the site's scrolling shell.
 */
export function SalesStory() {
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const index = Number((entry.target as HTMLElement).dataset.step);
        if (Number.isInteger(index)) setActive(index);
      }
    }, { rootMargin: "-45% 0px -50% 0px" });
    for (const node of items.current) if (node) observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const progress = SALES_STEPS.length > 1 ? active / (SALES_STEPS.length - 1) : 1;
  return (
    <section id="como-funciona" aria-labelledby="sales-story-title" className="scroll-mt-24">
      <div className="max-w-2xl">
        <p className="em-eyebrow">Como funciona</p>
        <h2 id="sales-story-title" className="em-title mt-3">Do anúncio à <Highlight>portaria</Highlight>, em uma conta só</h2>
        <p className="em-subtitle mt-4">Role a página e acompanhe um evento passando por cada etapa. As telas ao lado são exemplos montados com a interface do EventMap.</p>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
        <div className="relative">
          <div aria-hidden="true" className="absolute bottom-6 left-[21px] top-6 w-0.5 rounded-full bg-border">
            <div className="w-full origin-top rounded-full bg-primary transition-transform duration-300 motion-reduce:transition-none" style={{ height: "100%", transform: `scaleY(${progress})` }} />
          </div>
          <ol className="relative space-y-6 lg:space-y-0">
            {SALES_STEPS.map((step, index) => {
              const on = index === active;
              return (
                <li key={step.id} ref={(node) => { items.current[index] = node; }} data-step={index} aria-current={on ? "step" : undefined} className="relative pl-16 lg:flex lg:min-h-[56vh] lg:flex-col lg:justify-center">
                  <span aria-hidden="true" className={cn(styles.stepDot, "absolute left-0 top-0 flex size-11 items-center justify-center rounded-full border-2 text-sm font-bold lg:top-1/2 lg:-translate-y-1/2", on ? "border-primary bg-primary text-primary-foreground" : index < active ? "border-primary bg-card text-brand" : "border-border bg-card text-muted-foreground")}>{index + 1}</span>
                  <div className={cn(styles.stepText, "lg:opacity-50", on && "lg:opacity-100")}>
                    <p className="text-sm font-semibold text-brand"><span className="sr-only">Passo {index + 1}: </span>{step.kicker}</p>
                    <h3 className="mt-1 text-xl font-bold tracking-[-0.02em] sm:text-2xl">{step.title}</h3>
                    <p className="mt-2 max-w-md leading-7 text-muted-foreground">{step.text}</p>
                  </div>
                  <div className="mt-5 lg:hidden"><StoryVisual id={step.id} active={on} /></div>
                </li>
              );
            })}
          </ol>
        </div>

        <div aria-hidden="true" className="hidden lg:block">
          <div className="sticky top-[calc(var(--site-header-height,76px)+8vh)] overflow-clip rounded-[30px] border bg-[radial-gradient(120%_90%_at_100%_0%,hsl(var(--primary)/0.14),transparent_60%),hsl(var(--muted)/0.55)] p-8 xl:p-12">
            <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-20 size-60 rounded-full border-[48px] border-cta opacity-[var(--em-decoration-opacity)]" />
            <p className="relative mb-5 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-brand">Passo {active + 1} de {SALES_STEPS.length} · {SALES_STEPS[active].kicker}</p>
            <div className="relative grid">
              {SALES_STEPS.map((step, index) => (
                <div key={step.id} data-active={index === active} className={cn(styles.visual, "col-start-1 row-start-1")}>
                  <StoryVisual id={step.id} active={index === active} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
