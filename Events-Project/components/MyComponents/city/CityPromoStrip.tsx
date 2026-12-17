import Link from "next/link";
import { ArrowRight } from "lucide-react";

export type CityPromoStripProps = {
  href: string;
  label: string;
  /** Real count; the strip is not rendered below 1. */
  count: number;
  /** Singular and plural noun after the count ("festa" / "festas"). */
  unit?: { one: string; other: string };
  /** Short date tag on the left, e.g. "31 dez". */
  tag?: string;
};

/**
 * Discreet shortcut card: [31 DEZ] Réveillon em Campinas / 5 festas →.
 * Flat surface with the same border, card background and pill radius as the home chips; the brand lime appears only in the date tag.
 */
export function CityPromoStrip({ href, label, count, unit = { one: "evento", other: "eventos" }, tag }: CityPromoStripProps) {
  if (!Number.isFinite(count) || count < 1) return null;
  return (
    <Link
      href={href}
      className={`group inline-flex min-h-11 max-w-full items-center gap-3 rounded-full border border-border bg-card py-1 pr-4 text-left text-card-foreground transition-colors hover:border-foreground/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none ${tag ? "pl-1.5" : "pl-4"}`}
    >
      {tag && <span className="shrink-0 whitespace-nowrap rounded-full bg-cta px-2.5 py-1.5 text-[11px] font-semibold uppercase leading-none tracking-[0.08em] text-cta-foreground tabular-nums">{tag}</span>}
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium leading-[1.2]">{label}</span>
        <span className="truncate text-xs leading-[1.25] text-muted-foreground"><span className="tabular-nums">{count}</span> {count === 1 ? unit.one : unit.other}</span>
      </span>
      <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none" />
    </Link>
  );
}
