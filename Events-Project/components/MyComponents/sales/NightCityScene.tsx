"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { useMotionAllowed } from "@/components/MyComponents/landing/useLandingMotion";
import { ticketNetCents } from "@/lib/tickets";
import { formatBRL, formatCount } from "./salesData";
import { useInViewport } from "./useInViewport";
import styles from "./Sales.module.css";

/*
 * Simulação da abertura: pins caindo no mapa noturno, rota, contador de inscrições e Pix chegando.
 * Nada aqui é dado real: o rótulo "simulação" fica sempre visível e o leitor de tela ouve o mesmo aviso.
 */

const START = 148;
/** Example sales that rotate in the Pix card. Amounts are illustrative ticket prices. */
const SAMPLE_SALES = [
  { label: "Ingresso pista", cents: 4500 },
  { label: "Meia-entrada", cents: 2250 },
  { label: "Ingresso pista", cents: 4500 },
  { label: "Lote promocional", cents: 3500 },
] as const;

const PINS = [
  { x: 190, y: 132, big: true, delay: 0.2 },
  { x: 384, y: 254, big: true, delay: 0.55 },
  { x: 476, y: 120, big: false, delay: 0.9 },
  { x: 92, y: 300, big: false, delay: 1.15 },
  { x: 292, y: 352, big: false, delay: 1.4 },
  { x: 540, y: 300, big: false, delay: 1.65 },
] as const;

export function NightCityScene() {
  const ref = useRef<HTMLDivElement>(null);
  const motion = useMotionAllowed();
  const visible = useInViewport(ref);
  const [count, setCount] = useState(START);
  const [sale, setSale] = useState(0);

  useEffect(() => {
    if (!motion || !visible) return;
    const timer = window.setInterval(() => {
      setCount((value) => value + 1 + Math.floor(Math.random() * 3));
      setSale((value) => (value + 1) % SAMPLE_SALES.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [motion, visible]);

  const current = SAMPLE_SALES[sale];
  return (
    <div ref={ref} className={styles.scene} data-paused={!visible || undefined} role="img" aria-label="Simulação: eventos aparecendo como pins no mapa da cidade, inscrições subindo e um Pix de ingresso chegando na conta do organizador.">
      <svg viewBox="0 0 600 420" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice">
        <g className={styles.block}>
          <rect x="20" y="20" width="120" height="70" rx="10" /><rect x="210" y="16" width="170" height="60" rx="10" /><rect x="440" y="150" width="140" height="90" rx="10" />
          <rect x="24" y="150" width="100" height="100" rx="10" /><rect x="210" y="270" width="150" height="54" rx="10" /><rect x="420" y="340" width="160" height="66" rx="10" />
        </g>
        <path className={styles.river} d="M-10 200 C120 160 220 250 330 208 S520 150 610 182" strokeWidth="22" fill="none" strokeLinecap="round" />
        <g className={styles.street} strokeWidth="9" fill="none" strokeLinecap="round">
          <path d="M-10 118 L610 92" /><path d="M-10 262 L610 306" /><path d="M150 -10 L196 430" /><path d="M424 -10 L384 430" />
          <path d="M-10 384 Q300 350 610 226" strokeWidth="5" />
        </g>
        <path className={styles.route} d="M190 134 C258 176 322 232 384 256" stroke="hsl(var(--cta))" strokeWidth="3" fill="none" strokeLinecap="round" />
        {PINS.map((pin, index) => (
          <g key={index}>
            {pin.big && <circle className={styles.ring} style={{ animationDelay: `${pin.delay + 0.4}s` }} cx={pin.x} cy={pin.y} r="11" fill="none" stroke="hsl(var(--cta))" strokeWidth="2" />}
            <g className={styles.pin} style={{ animationDelay: `${pin.delay}s` }}>
              {pin.big ? (
                <>
                  <path d={`M${pin.x} ${pin.y}c-12 0-20-9-20-19a20 20 0 0 1 40 0c0 10-8 19-20 19z`} transform="translate(0,-6)" fill="hsl(var(--primary))" />
                  <circle cx={pin.x} cy={pin.y - 25} r="7" fill="hsl(var(--cta))" />
                </>
              ) : (
                <>
                  <path d={`M${pin.x} ${pin.y}c-9 0-15-7-15-14a15 15 0 0 1 30 0c0 7-6 14-15 14z`} fill="hsl(var(--primary) / 0.75)" />
                  <circle cx={pin.x} cy={pin.y - 15} r="5" fill="hsl(var(--night-fg))" />
                </>
              )}
            </g>
          </g>
        ))}
      </svg>

      <div className={`${styles.float} ${styles.counter}`}>
        <span className={styles.floatLabel}>Inscrições</span>
        <span className={styles.counterValue}>{formatCount(count)}</span>
      </div>

      <div className={`${styles.float} ${styles.eventCard}`}>
        <span className={styles.floatLabel}>Evento de exemplo</span>
        <span className="mt-0.5 block text-[13px] font-semibold leading-tight">Show no parque</span>
        <span className="mt-1 flex items-center gap-1 text-[11px] text-[hsl(var(--night-muted))]"><MapPin className="size-3" aria-hidden="true" />Sáb · 20h · a 1,2 km</span>
      </div>

      <div key={sale} className={`${styles.float} ${styles.pix} ${motion ? styles.pixLive : ""}`}>
        <span className={styles.pixIcon}>PIX</span>
        <span>
          <span className={styles.floatLabel}>Pix recebido · {current.label}</span>
          <strong className="block text-sm leading-tight">{formatBRL(current.cents)}</strong>
          <span className="block text-[11px] text-[hsl(var(--night-muted))]">você recebe {formatBRL(ticketNetCents(current.cents))}</span>
        </span>
      </div>

      <span className={styles.simTag}>simulação</span>
    </div>
  );
}
