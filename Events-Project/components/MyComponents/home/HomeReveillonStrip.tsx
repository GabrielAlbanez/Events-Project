import { CityPromoStrip } from "@/components/MyComponents/city/CityPromoStrip";
import { MarketingClickArea } from "@/components/MyComponents/share/MarketingClickArea";
import { REVEILLON_CITIES, REVEILLON_DATE_TAG, REVEILLON_HOME_CITY, reveillonPath } from "@/lib/reveillon";

/** "[31 DEZ] Réveillon em Campinas / 5 festas confirmadas →" at the top of the home. Nothing when `count` is null (outside the window or 0). */
export function HomeReveillonStrip({ count }: { count: number | null }) {
  if (count === null || count < 1) return null;
  return (
    <MarketingClickArea metricKey="reveillon_home_click" className="flex min-w-0">
      <CityPromoStrip
        href={reveillonPath(REVEILLON_HOME_CITY)}
        label={`Réveillon em ${REVEILLON_CITIES[REVEILLON_HOME_CITY].name}`}
        count={count}
        unit={{ one: "festa confirmada", other: "festas confirmadas" }}
        tag={REVEILLON_DATE_TAG}
      />
    </MarketingClickArea>
  );
}
