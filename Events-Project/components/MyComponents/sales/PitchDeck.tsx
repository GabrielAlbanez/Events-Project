"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, ClipboardList, CreditCard, Megaphone, ScanLine, Ticket, Sparkles, MapPinned } from "lucide-react";
import { DEMO_DATA_CAPTION, REAL_UI_CAPTION } from "@/components/MyComponents/landing/DeviceFrames";
import { Highlight } from "@/components/ui/highlight";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import { PROMOTION_PACKAGES } from "@/lib/promotions";
import { TICKET_FEE_PERCENT, ticketFeeCents, ticketNetCents } from "@/lib/tickets";
import { cn } from "@/lib/utils";
import { NightCityScene } from "./NightCityScene";
import { PublicStatsStrip } from "./PublicStatsStrip";
import { SALES_STEPS, formatBRL, type PublicStatItem } from "./salesData";
import styles from "./Sales.module.css";

type Slide = { id: string; label: string; content: ReactNode };

const EXAMPLE_TICKET_CENTS = 4000;
const title = "text-balance text-[clamp(30px,4.6vw,60px)] font-bold leading-[1.04] tracking-[-0.035em] text-white";
const lead = "mt-4 max-w-2xl text-base leading-7 text-[hsl(var(--night-muted))] sm:text-lg";
const eyebrow = "em-eyebrow !text-cta";
const tile = "rounded-[22px] border border-white/12 bg-white/[0.04] p-5";
const rise = (index: number) => ({ className: styles.rise, style: { animationDelay: `${0.08 + index * 0.08}s` } });

function Shot({ src, alt, width, height, caption, phone = false }: { src: string; alt: string; width: number; height: number; caption: string; phone?: boolean }) {
  return (
    <figure className={cn("m-0 min-w-0", phone && "mx-auto w-[min(100%,220px)]")}>
      <div className={cn("relative overflow-hidden border border-white/15 bg-white/5 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.8)]", phone ? "rounded-[28px]" : "rounded-[16px]")} style={{ aspectRatio: phone ? "9 / 17" : `${width} / ${height}` }}>
        <Image src={src} alt={alt} fill sizes={phone ? "220px" : "(min-width: 1024px) 640px, 92vw"} className="object-cover object-top" />
      </div>
      <figcaption className="mt-2 text-xs text-[hsl(var(--night-muted))]">{caption}</figcaption>
    </figure>
  );
}

function buildSlides(stats: PublicStatItem[]): Slide[] {
  const slides: Slide[] = [
    {
      id: "capa", label: "EventMap",
      content: (
        <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <p {...rise(0)}><span className={eyebrow}>Apresentação</span></p>
            <h1 className={cn(title, styles.rise)} style={{ animationDelay: "0.12s" }}>O <Highlight>mapa</Highlight> onde a cidade escolhe o que fazer</h1>
            <p className={cn(lead, styles.rise)} style={{ animationDelay: "0.2s" }}>Para o público, eventos perto de você no mapa. Para quem organiza, uma conta só para publicar, receber inscrições, vender por Pix e fazer o check-in na porta.</p>
            <p className="mt-6 hidden text-sm text-[hsl(var(--night-muted))] sm:block">Use as setas ← e → do teclado ou os botões abaixo.</p>
          </div>
          <div {...rise(3)}><NightCityScene /></div>
        </div>
      ),
    },
    {
      id: "problema", label: "O problema",
      content: (
        <div>
          <p className={eyebrow}>O problema</p>
          <h2 className={cn(title, "mt-3 max-w-3xl")}>Organizar evento ainda é um <Highlight>quebra-cabeça</Highlight></h2>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {[
              { icon: Megaphone, t: "Divulgação espalhada", d: "O evento fica preso em posts e grupos, longe de quem procura o que fazer por perto." },
              { icon: ClipboardList, t: "Uma ferramenta para cada etapa", d: "Inscrição num lugar, pagamento em outro, controle de lotação na planilha." },
              { icon: ScanLine, t: "Portaria no improviso", d: "Lista impressa, nome conferido na mão e fila na entrada." },
              { icon: CreditCard, t: "Pouca visão do resultado", d: "Difícil saber quem viu, quem se inscreveu e quem realmente apareceu." },
            ].map((item, index) => (
              <li key={item.t} {...rise(index)}><div className={tile}><item.icon className="size-6 text-cta" aria-hidden="true" /><h3 className="mt-3 text-lg font-semibold text-white">{item.t}</h3><p className="mt-1 text-sm leading-6 text-[hsl(var(--night-muted))]">{item.d}</p></div></li>
            ))}
          </ul>
        </div>
      ),
    },
    {
      id: "solucao", label: "A solução",
      content: (
        <div>
          <p className={eyebrow}>A solução</p>
          <h2 className={cn(title, "mt-3 max-w-3xl")}>Uma conta, do anúncio à <Highlight>portaria</Highlight></h2>
          <ol className={cn(styles.timeline, "mt-10 grid gap-4 lg:grid-cols-6")}>
            <span aria-hidden="true" className={styles.timelineLine} />
            {SALES_STEPS.map((step, index) => (
              <li key={step.id} className={cn("relative flex gap-4 lg:flex-col lg:gap-3", styles.rise)} style={{ animationDelay: `${0.1 + index * 0.1}s` }}>
                <span aria-hidden="true" className="relative z-[1] flex size-11 shrink-0 items-center justify-center rounded-full bg-cta font-bold text-cta-foreground">{index + 1}</span>
                <span><span className="block text-sm font-semibold text-cta"><span className="sr-only">Passo {index + 1}: </span>{step.kicker}</span><span className="mt-0.5 block font-semibold leading-snug text-white">{step.title}</span></span>
              </li>
            ))}
          </ol>
        </div>
      ),
    },
    {
      id: "receita", label: "Como o dinheiro entra",
      content: (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center">
          <div>
            <p className={eyebrow}>Modelo de receita</p>
            <h2 className={cn(title, "mt-3")}>Publicar é grátis. A receita vem do <Highlight>resultado</Highlight></h2>
            <p className={lead}>Quem paga é o organizador, e só quando ganha visibilidade ou vende. Mais eventos atraem mais público, que gera mais vendas, que atrai mais organizadores.</p>
          </div>
          <ul className="space-y-3">
            <li {...rise(0)}><div className={cn(tile, "flex items-center gap-4")}><Ticket className="size-7 shrink-0 text-cta" aria-hidden="true" /><div className="min-w-0 flex-1"><p className="font-semibold text-white">Ingressos por Pix</p><p className="text-sm leading-6 text-[hsl(var(--night-muted))]">{TICKET_FEE_PERCENT}% por ingresso vendido, retido do valor do organizador. Exemplo: ingresso de {formatBRL(EXAMPLE_TICKET_CENTS)} → {formatBRL(ticketFeeCents(EXAMPLE_TICKET_CENTS))} para o EventMap e {formatBRL(ticketNetCents(EXAMPLE_TICKET_CENTS))} para o organizador.</p></div><p className="font-mono text-2xl font-bold text-cta">{TICKET_FEE_PERCENT}%</p></div></li>
            {PROMOTION_PACKAGES.map((item, index) => (
              <li key={item.id} {...rise(index + 1)}><div className={cn(tile, "flex items-center gap-4")}><Sparkles className="size-7 shrink-0 text-cta" aria-hidden="true" /><div className="min-w-0 flex-1"><p className="font-semibold text-white">Destaque de {item.label}</p><p className="text-sm leading-6 text-[hsl(var(--night-muted))]">Topo da agenda, selo patrocinado e pin maior no mapa.</p></div><p className="font-mono text-2xl font-bold text-cta">{formatBRL(item.amountCents)}</p></div></li>
            ))}
            <li {...rise(PROMOTION_PACKAGES.length + 1)}><div className={cn(tile, "flex items-center gap-4")}><MapPinned className="size-7 shrink-0 text-white/70" aria-hidden="true" /><div className="min-w-0 flex-1"><p className="font-semibold text-white">Publicar, inscrever e fazer check-in</p><p className="text-sm leading-6 text-[hsl(var(--night-muted))]">Grátis no piloto: é o que traz organizadores e eventos para o mapa.</p></div><p className="font-semibold text-white/80">Grátis</p></div></li>
          </ul>
        </div>
      ),
    },
  ];

  if (stats.length > 0) slides.push({
    id: "numeros", label: "Números ao vivo",
    content: (
      <div>
        <p className={eyebrow}>Ao vivo</p>
        <h2 className={cn(title, "mt-3 max-w-3xl")}>O que já acontece no <Highlight>EventMap</Highlight></h2>
        <p className={lead}>Totais lidos da plataforma no momento em que esta página foi aberta.</p>
        <PublicStatsStrip items={stats} variant="dark" className="mt-8" />
      </div>
    ),
  });

  slides.push(
    {
      id: "produto", label: "O produto",
      content: (
        <div>
          <p className={eyebrow}>Tour do produto</p>
          <h2 className={cn(title, "mt-3 max-w-3xl")}>O produto já está no <Highlight>ar</Highlight></h2>
          <div className="mt-8 grid items-end gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.6fr)_minmax(0,1.2fr)]">
            <div {...rise(0)}><Shot src="/landing/descoberta-mapa.jpg" width={2000} height={1280} caption={`Descoberta no mapa · ${REAL_UI_CAPTION}`} alt="Tela de descoberta do EventMap com a lista de eventos próximos à esquerda e o mapa com os pins à direita" /></div>
            <div className={cn(styles.rise, "hidden sm:block")} style={{ animationDelay: "0.16s" }}><Shot phone src="/landing/evento-celular.jpg" width={1170} height={1992} caption="Página do evento no celular" alt="Página de um evento no celular, com o cartaz, o título e a barra fixa com valor e botões" /></div>
            <div {...rise(2)}><Shot src="/landing/painel-resultados.jpg" width={1800} height={1140} caption={`Resultados do organizador · ${DEMO_DATA_CAPTION}`} alt="Página de resultados do organizador com visualizações, cliques em ingressos e favoritos por evento" /></div>
          </div>
        </div>
      ),
    },
    {
      id: "convite", label: "Próximo passo",
      content: (
        <div className="mx-auto max-w-3xl text-center">
          <p className={eyebrow}>Próximo passo</p>
          <h2 className={cn(title, "mt-3")}>Vamos colocar a cidade no <Highlight>mapa</Highlight></h2>
          <p className={cn(lead, "mx-auto")}>Conheça a página para organizadores, veja como o público usa o EventMap ou publique um evento agora mesmo.</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/para-organizadores" className="em-btn em-btn-primary min-h-12 px-6">Ver página para organizadores<ArrowRight className="size-4" aria-hidden="true" /></Link>
            <Link href="/conheca" className="em-btn min-h-12 border-white/25 bg-white/5 px-6 text-white hover:bg-white/10">Como funciona para o público</Link>
          </div>
        </div>
      ),
    },
  );
  return slides;
}

/** Full-screen animated deck for investors and partners. Keyboard ← → (also PageUp/PageDown, Home/End), buttons and swipe. */
export function PitchDeck({ stats }: { stats: PublicStatItem[] }) {
  const slides = useMemo(() => buildSlides(stats), [stats]);
  const [[index, direction], setState] = useState<[number, number]>([0, 1]);
  const reduce = useReducedMotion();
  const pointer = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => { trackMarketing("pitch_view"); }, []);

  const go = useCallback((next: number) => {
    setState(([current]) => {
      const target = Math.min(slides.length - 1, Math.max(0, next));
      return target === current ? [current, 0] : [target, target > current ? 1 : -1];
    });
  }, [slides.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.key === "ArrowRight" || event.key === "PageDown") { event.preventDefault(); setState(([current]) => current < slides.length - 1 ? [current + 1, 1] : [current, 0]); }
      else if (event.key === "ArrowLeft" || event.key === "PageUp") { event.preventDefault(); setState(([current]) => current > 0 ? [current - 1, -1] : [current, 0]); }
      else if (event.key === "Home") { event.preventDefault(); go(0); }
      else if (event.key === "End") { event.preventDefault(); go(slides.length - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, slides.length]);

  const onPointerDown = (event: ReactPointerEvent) => { if (event.pointerType !== "mouse") pointer.current = { x: event.clientX, y: event.clientY }; };
  const onPointerUp = (event: ReactPointerEvent) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(event.clientY - start.y) * 1.5) go(index + (dx < 0 ? 1 : -1));
  };

  const slide = slides[index];
  const offset = reduce ? 0 : 48;
  return (
    <LazyMotion features={domAnimation}>
      <section aria-roledescription="apresentação" aria-label="Apresentação do EventMap" className={cn(styles.deck, styles.night, "em-on-dark flex flex-col")}>
        <div aria-hidden="true" className={styles.heroRing} />
        <div aria-hidden="true" className={styles.heroGlow} />
        <p className="sr-only" aria-live="polite">Slide {index + 1} de {slides.length}: {slide.label}</p>

        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-6 sm:px-8 lg:px-10" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
          <div className="flex items-center justify-between gap-3 text-sm text-[hsl(var(--night-muted))]">
            <span className="font-semibold text-white">EventMap</span>
            <span className="font-mono tabular-nums" aria-hidden="true">{String(index + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}</span>
          </div>
          <div className="flex flex-1 items-center py-8 sm:py-10">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <m.div
                key={slide.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} de ${slides.length}: ${slide.label}`}
                className="w-full"
                initial={{ opacity: 0, x: direction * offset }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -direction * offset }}
                transition={{ duration: reduce ? 0.12 : 0.32, ease: [0.22, 1, 0.36, 1] }}
              >
                {slide.content}
              </m.div>
            </AnimatePresence>
          </div>
        </div>

        <nav aria-label="Navegação da apresentação" className={cn(styles.deckControls, "border-t border-white/10 bg-[hsl(var(--night)/0.92)] backdrop-blur")}>
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8 lg:px-10">
            <button type="button" onClick={() => go(index - 1)} disabled={index === 0} className="em-btn min-h-11 border-white/20 bg-white/5 px-4 text-white hover:bg-white/10 disabled:opacity-40"><ArrowLeft className="size-4" aria-hidden="true" /><span className="hidden sm:inline">Anterior</span><span className="sr-only sm:hidden">Slide anterior</span></button>
            <p className="font-mono text-sm tabular-nums text-white sm:hidden" aria-hidden="true">{index + 1} / {slides.length}</p>
            <ol className="hidden min-w-0 flex-wrap items-center justify-center gap-1 sm:flex">
              {slides.map((item, itemIndex) => (
                <li key={item.id}>
                  <button type="button" onClick={() => go(itemIndex)} aria-label={`Ir para o slide ${itemIndex + 1}: ${item.label}`} aria-current={itemIndex === index ? "step" : undefined} className="group flex size-11 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta">
                    <span className={cn("block h-2 rounded-full transition-all duration-300 motion-reduce:transition-none", itemIndex === index ? "w-6 bg-cta" : "w-2 bg-white/35 group-hover:bg-white/60")} />
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => go(index + 1)} disabled={index === slides.length - 1} className="em-btn em-btn-primary min-h-11 px-4 disabled:opacity-40"><span className="hidden sm:inline">Próximo</span><span className="sr-only sm:hidden">Próximo slide</span><ArrowRight className="size-4" aria-hidden="true" /></button>
          </div>
        </nav>
      </section>
    </LazyMotion>
  );
}
