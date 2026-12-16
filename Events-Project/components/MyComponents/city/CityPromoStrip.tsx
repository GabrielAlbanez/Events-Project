import Link from "next/link";
import { Sparkles } from "lucide-react";

export type CityPromoStripProps = {
  href: string;
  label: string;
  /** Real count; the strip is not rendered below 1. */
  count: number;
  /** Singular and plural noun after the count ("festa" / "festas"). */
  unit?: { one: string; other: string };
};

/** Discreet shortcut on a city page, e.g. "Réveillon em Campinas · 3 festas →". */
export function CityPromoStrip({ href, label, count, unit = { one: "evento", other: "eventos" } }: CityPromoStripProps) {
  if (!Number.isFinite(count) || count < 1) return null;
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-primary/25 bg-primary/[0.06] px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none"
    >
      <Sparkles aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" />
      <span className="min-w-0">{label} · <span className="whitespace-nowrap"><span className="tabular-nums">{count}</span> {count === 1 ? unit.one : unit.other}</span></span>
      <span aria-hidden="true" className="text-brand">→</span>
    </Link>
  );
}
