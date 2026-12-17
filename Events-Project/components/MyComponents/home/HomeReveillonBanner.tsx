import { ArrowRight, Moon } from "lucide-react";
import { MarketingClickArea } from "@/components/MyComponents/share/MarketingClickArea";
import { REVEILLON_DATE_TAG, partyCount, type ReveillonHomeSeason } from "@/lib/reveillon";
import styles from "./LuxuryHome.module.css";

/**
 * Réveillon season card under the home title (15/12 to 01/01, only with parties): days to New Year, the real number of
 * parties, the lowest price when known, and a button that runs the home search already filtered to them.
 */
export function HomeReveillonBanner({ season, onOpen }: { season: ReveillonHomeSeason; onOpen: () => void }) {
  return <section className={styles.seasonBanner} aria-labelledby="home-reveillon-title" data-intro-step="search">
    <div className={styles.seasonCopy}>
      <p className={styles.seasonEyebrow}><span className={styles.seasonTag}>{REVEILLON_DATE_TAG}</span><span id="home-reveillon-title">Réveillon em {season.cityName}</span></p>
      <p className={styles.seasonCountdown}><Moon size={20} aria-hidden="true" />{season.daysLabel}</p>
      <p className={styles.seasonFacts}>{partyCount(season.count)} {season.count === 1 ? "confirmada" : "confirmadas"}{season.priceLabel && <> · {season.priceLabel}</>}</p>
    </div>
    <MarketingClickArea metricKey="reveillon_home_click" className={styles.seasonActionArea}>
      <button type="button" className={styles.seasonAction} onClick={onOpen}>Ver festas de Réveillon <ArrowRight size={17} aria-hidden="true" /></button>
    </MarketingClickArea>
  </section>;
}
