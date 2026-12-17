"use client";

import { useState, type CSSProperties } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { MarketingClickArea } from "@/components/MyComponents/share/MarketingClickArea";
import { REVEILLON_DATE_TAG, partyCount, type ReveillonHomeSeason } from "@/lib/reveillon";
import styles from "./LuxuryHome.module.css";

const MAX_FIREWORKS = 6;
const SPOKES = Array.from({ length: 12 }, (_, spoke) => spoke);
/** Point of the burst (viewBox centred at 0,0), rounded so server and browser print the same path. */
const point = (angle: number, radius: number) => `${(Math.sin(angle * Math.PI / 180) * radius).toFixed(1)} ${(-Math.cos(angle * Math.PI / 180) * radius).toFixed(1)}`;
/** 12 strokes, long and short in turn, and a ring of 12 dots between them (zero-length strokes with round caps). */
const RAYS = SPOKES.map(spoke => `M${point(spoke * 30, spoke % 2 ? 17 : 13)}L${point(spoke * 30, spoke % 2 ? 29 : 37)}`).join("");
const DOTS = SPOKES.map(spoke => `M${point(spoke * 30 + 15, 45)}h.01`).join("");

/** Generic city silhouette (1080 x 60): composed from the right edge, so narrow scenes simply show fewer buildings. */
const SKYLINE_BACK = "M0 60V32H38V22H66V36H118V18H148V34H196V12H222V30H270V24H304V37H342V15H372V32H424V21H452V34H506V17H536V31H574V23H606V36H648V10H672V30H712V19H742V34H774V14H802V32H838V22H860V36H906V17H932V30H968V13H994V33H1030V24H1058V36H1080V60Z";
const SKYLINE_FRONT = "M0 60V40H26V30H56V46H72V24H87V14H89V24H104V42H132V36L160 28V47H178V32H184V27H200V32H208V44H240V20H262V38H288V46H322V27H350V40H382V32H406V47H440V28H446V22H462V28H470V39H498V45H528V30H541V20H543V30H556V42H590V25L616 33V46H642V35H676V18H700V40H728V47H760V29H790V42H816V32H822V26H840V32H848V45H872V17H884V7H886V17H898V37H926V46H956V33L984 25V40H1012V47H1040V34H1066V44H1080V60Z";
const WINDOWS = "M34 36h3v3h-3zM94 30h3v3h-3zM246 27h3v3h-3zM253 36h3v3h-3zM332 34h3v3h-3zM452 34h3v3h-3zM534 37h3v3h-3zM602 37h3v3h-3zM682 25h3v3h-3zM689 37h3v3h-3zM768 36h3v3h-3zM778 45h3v3h-3zM829 33h3v3h-3zM877 24h3v3h-3zM889 33h3v3h-3zM877 42h3v3h-3zM910 43h3v3h-3zM970 37h3v3h-3zM977 46h3v3h-3z";

/**
 * Réveillon season card under the home title (15/12 to 01/01, only with parties): days to New Year, the real number of
 * parties, the lowest price when known, and a button that runs the home search already filtered to them.
 * The night-sky scene is decorative, but its count is real: one firework per confirmed party, up to 6.
 */
export function HomeReveillonBanner({ season, onOpen }: { season: ReveillonHomeSeason; onOpen: () => void }) {
  const [playing, setPlaying] = useState(true);
  const fireworks = Array.from({ length: Math.min(season.count, MAX_FIREWORKS) }, (_, index) => index);
  return <section className={styles.seasonBanner} aria-labelledby="home-reveillon-title" data-intro-step="search">
    <div className={styles.seasonCopy}>
      <p className={styles.seasonEyebrow}><span className={styles.seasonTag}>{REVEILLON_DATE_TAG}</span><span id="home-reveillon-title">Réveillon em {season.cityName}</span></p>
      <p className={styles.seasonCountdown}>{season.daysLabel}</p>
      <p className={styles.seasonFacts}>{partyCount(season.count)} {season.count === 1 ? "confirmada" : "confirmadas"}{season.priceLabel && <> · {season.priceLabel}</>}</p>
    </div>
    <MarketingClickArea metricKey="reveillon_home_click" className={styles.seasonActionArea}>
      <button type="button" className={styles.seasonAction} onClick={onOpen}>Ver festas de Réveillon <ArrowRight size={17} aria-hidden="true" /></button>
    </MarketingClickArea>
    <div className={styles.seasonScene} aria-hidden="true" data-playing={playing}>
      <svg className={styles.seasonStars}><circle cx="15%" cy="50%" r="1" /><circle cx="36%" cy="12%" r="1.1" /><circle cx="53%" cy="7%" r=".8" /><circle cx="66%" cy="50%" r=".9" /><circle cx="95%" cy="38%" r="1" /></svg>
      <svg className={styles.seasonMoon} viewBox="0 0 20 20"><path d="M12.6 1.4A9 9 0 1 0 18.6 12.4A7.9 7.9 0 1 1 12.6 1.4Z" /></svg>
      <div className={styles.seasonFireworks}>
        {fireworks.map(index => <span key={index} className={styles.seasonFirework} style={{ "--i": index } as CSSProperties}>
          <span className={styles.seasonRocket} />
          <svg className={styles.seasonRays} viewBox="-50 -50 100 100"><path d={RAYS} /></svg>
          <svg className={styles.seasonDots} viewBox="-50 -50 100 100"><path d={DOTS} /></svg>
        </span>)}
      </div>
      <svg className={styles.seasonSkyline} viewBox="0 0 1080 60"><path d={SKYLINE_BACK} /><path d={SKYLINE_FRONT} /><path d={WINDOWS} /></svg>
    </div>
    <button type="button" className={styles.seasonToggle} aria-label={playing ? "Pausar animação" : "Retomar animação"} onClick={() => setPlaying(current => !current)}>
      <span className={styles.seasonToggleIcon}>{playing ? <Pause size={12} fill="currentColor" aria-hidden="true" /> : <Play size={12} fill="currentColor" aria-hidden="true" />}</span>
    </button>
  </section>;
}
