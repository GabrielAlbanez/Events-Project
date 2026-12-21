"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, LazyMotion, m, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { animationConfig, loadAnimationFeatures } from "@/components/animations/config";
import { useSocketStatus } from "@/context/SocketContext";
import { bannerSource, isExternalImage } from "@/lib/eventDetail";
import { EventSlot } from "./EventDetailProvider";
import { heroControl } from "./heroControl";
import { scrollParent } from "./scrollParent";

type EventHeroProps = { name: string; banner: string | null | undefined; /** "Qui, 31 dez · 21:00 · Local", for the compact header. */ summary: string };

/** Share of the scroll the image gives back: it leaves the screen 30% slower than the page. */
const PARALLAX = 0.3;
/** Site header (76px) plus the row of shortcuts, of the image or of the compact header: the global connection notice starts below it. */
const FIXED_TOP = "140px";
/** Room the sticky side column gives to that notice while it is on screen (it shows up after the same 1.5s offline). */
const NOTICE_ROOM = "3.5rem";
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Top of the event page: a blurred copy of the artwork behind the whole, uncropped image. Fixed height, so nothing jumps while it loads.
 * Once it leaves the screen, a compact header with the same shortcuts takes its place.
 */
export function EventHero({ name, banner, summary }: EventHeroProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const candidate = bannerSource(banner);
  const source = candidate && candidate !== failed ? candidate : null;
  const external = source ? isExternalImage(source) : false;
  const heroRef = useRef<HTMLElement>(null);
  // The page scrolls inside the site shell, not in the window. Declared before useScroll, which reads the ref in its own layout effect.
  const container = useRef<HTMLElement | null>(null);
  useIsomorphicLayoutEffect(() => { container.current = scrollParent(heroRef.current); }, []);
  const { scrollY } = useScroll({ container });
  // null while the preference is unknown: still until there is a clear "no reduction".
  const animated = useReducedMotion() === false;
  const y = useTransform(scrollY, value => animated ? value * PARALLAX : 0);
  // The image slides past its own fade: a second one, which does not move, comes in with the scroll and keeps the base soft.
  const baseFade = useTransform(scrollY, [0, 100], animated ? [0, 1] : [0, 0]);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof IntersectionObserver === "undefined") return;
    // 76px: the site header covers that part of the screen.
    const observer = new IntersectionObserver(([entry]) => setCompact(!entry.isIntersecting && entry.boundingClientRect.top < 0), { rootMargin: "-76px 0px 0px 0px" });
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);
  const connected = useSocketStatus();
  useEffect(() => {
    // The notice lives outside the site shell, so it reads the root value; everything inside the shell keeps its own 76px.
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--site-header-height", FIXED_TOP);
    return () => { rootStyle.removeProperty("--site-header-height"); };
  }, []);
  useEffect(() => {
    if (connected) return;
    const rootStyle = document.documentElement.style;
    const timer = window.setTimeout(() => rootStyle.setProperty("--event-notice-room", NOTICE_ROOM), 1500);
    return () => { window.clearTimeout(timer); rootStyle.removeProperty("--event-notice-room"); };
  }, [connected]);
  // An image that failed before hydration never fires onError in React.
  const check = (image: HTMLImageElement | null) => { if (image?.complete && image.naturalWidth === 0 && candidate) setFailed(candidate); };
  return <LazyMotion features={loadAnimationFeatures} strict><section ref={heroRef} aria-label="Imagem e atalhos do evento" data-event-hero className={`relative isolate -mx-4 overflow-hidden sm:-mx-6 lg:-mx-10 ${source ? "h-[clamp(272px,72vw,340px)] sm:h-[400px] lg:h-[440px]" : "h-[76px]"}`}>
    {source && <m.div style={{ y }} className="absolute inset-0">
      <Image src={source} alt="" aria-hidden="true" fill sizes="96px" unoptimized={external} className="pointer-events-none scale-110 object-cover blur-[28px] brightness-50" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-background to-transparent" />
      <div className="absolute inset-x-4 bottom-5 top-[68px] flex items-center justify-center sm:inset-x-6 sm:bottom-8 lg:inset-x-44 lg:top-8">
        <Image ref={check} src={source} alt={`Imagem de divulgação: ${name}`} width={1200} height={675} priority sizes="(min-width: 1024px) 960px, 100vw" unoptimized={external} onError={() => setFailed(candidate)} className="h-auto max-h-full w-auto max-w-full rounded-[18px] shadow-[0_18px_44px_-14px_rgb(0_0_0/0.75)]" />
      </div>
    </m.div>}
    {source && <m.div aria-hidden="true" style={{ opacity: baseFade }} className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-background to-transparent sm:h-28" />}
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-background to-transparent" />
    <div className="absolute inset-x-0 top-0 mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-3 sm:px-6 lg:pt-4 min-[1200px]:px-0">
      <Link href="/EventsCreated" className={`${heroControl} px-4`}><ArrowLeft aria-hidden="true" className="h-4 w-4" />Agenda</Link>
      <EventSlot name="hero" className="flex min-h-11 min-w-[96px] justify-end gap-2" />
    </div>
  </section>
  <div className="sticky top-[var(--site-header-height,76px)] z-30 -mx-4 h-0 sm:-mx-6 lg:-mx-10">
    <AnimatePresence initial={false}>
      {compact && <m.div key="compact" role="region" aria-label="Resumo do evento" data-event-compact initial={animated ? { opacity: 0, y: -12 } : false} animate={{ opacity: 1, y: 0 }} exit={animated ? { opacity: 0, y: -12 } : { opacity: 0, transition: { duration: 0 } }} transition={{ duration: animated ? 0.2 : 0, ease: animationConfig.ease }} className="border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2.5 px-4 sm:px-6 min-[1200px]:px-0">
          <Link href="/EventsCreated" aria-label="Voltar à agenda" className={heroControl}><ArrowLeft aria-hidden="true" className="h-5 w-5" /></Link>
          {source && <Image src={source} alt="" width={40} height={40} sizes="40px" unoptimized={external} className="h-10 w-10 shrink-0 rounded-[10px] bg-muted object-cover" />}
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold leading-5">{name}</p><p className="truncate text-xs leading-4 text-muted-foreground">{summary}</p></div>
          <EventSlot name="compact" className="flex min-h-11 min-w-11 justify-end" />
        </div>
      </m.div>}
    </AnimatePresence>
  </div></LazyMotion>;
}
