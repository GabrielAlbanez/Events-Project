"use client";

import { useEffect, type ReactNode } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { Highlight } from "@/components/ui/highlight";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import { NightCityScene } from "./NightCityScene";
import { SalesCtaLink } from "./SalesCtaLink";
import { salesPrimaryCta } from "./salesData";
import styles from "./Sales.module.css";

export type SalesCta = { href: string; label: string };

type SalesHeroProps = { primary: SalesCta; secondary?: SalesCta; note: ReactNode };

/** Opening of /para-organizadores: outcome headline, one primary action and the night-city simulation. */
export function SalesHero({ primary, secondary, note }: SalesHeroProps) {
  useEffect(() => { trackMarketing("organizer_page_view"); }, []);

  return (
    <section aria-labelledby="sales-hero-title" data-sales-hero className={`${styles.hero} em-on-dark px-5 py-10 sm:px-10 sm:py-14 lg:px-14`}>
      <div aria-hidden="true" className={styles.heroRing} />
      <div aria-hidden="true" className={styles.heroGlow} />
      <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12">
        <div className="min-w-0">
          <p className="em-eyebrow !text-cta"><Sparkles className="size-4" aria-hidden="true" />Para organizadores</p>
          <h1 id="sales-hero-title" className="mt-4 text-balance text-[clamp(34px,4.1vw,58px)] font-bold leading-[1.02] tracking-[-0.035em] text-white">
            Encha seu próximo evento. Receba o <Highlight>Pix</Highlight> direto na sua conta.
          </h1>
          <p className={`${styles.heroMuted} mt-5 max-w-xl text-base leading-7 sm:text-lg`}>
            Publique grátis, apareça no mapa de quem procura o que fazer por perto, receba inscrições ou venda ingressos por Pix e faça o check-in por QR na porta. Tudo em uma conta só.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <SalesCtaLink href={primary.href} className={salesPrimaryCta}>{primary.label}<ArrowRight className="size-4" aria-hidden="true" /></SalesCtaLink>
            {secondary && <SalesCtaLink href={secondary.href} className="em-btn min-h-12 border-white/25 bg-white/5 px-6 text-white hover:bg-white/10">{secondary.label}</SalesCtaLink>}
          </div>
          <p className={`${styles.heroMuted} mt-5 max-w-xl text-sm leading-6`}>{note}</p>
        </div>
        <NightCityScene />
      </div>
    </section>
  );
}
