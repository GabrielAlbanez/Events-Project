"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { SalesCtaLink } from "./SalesCtaLink";
import styles from "./Sales.module.css";

/**
 * Phone-only action bar. It appears after the hero leaves the screen and hides again while the
 * activation form or the final call to action is visible, so it never covers the form it points to.
 * The page reserves bottom padding on phones for it.
 */
export function StickyCtaBar({ href, label }: { href: string; label: string }) {
  const [heroVisible, setHeroVisible] = useState(true);
  const [targetVisible, setTargetVisible] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const hero = document.querySelector("[data-sales-hero]");
    const targets = Array.from(document.querySelectorAll("[data-sales-hide-sticky]"));
    const seen = new Map<Element, boolean>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === hero) setHeroVisible(entry.isIntersecting);
        else seen.set(entry.target, entry.isIntersecting);
      }
      setTargetVisible([...seen.values()].some(Boolean));
    });
    if (hero) observer.observe(hero);
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, []);

  const visible = !heroVisible && !targetVisible;
  return (
    <div className={styles.stickyBar} data-visible={visible} aria-hidden={!visible || undefined}>
      <div className="flex items-center gap-3 rounded-full border bg-card/95 p-1.5 pl-4 shadow-[var(--em-shadow-elevated)] backdrop-blur">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">Seu evento no mapa</p>
        <SalesCtaLink href={href} className="em-btn em-btn-primary min-h-11 px-4 text-sm">{label}<ArrowRight className="size-4" aria-hidden="true" /></SalesCtaLink>
      </div>
    </div>
  );
}
