import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "@/components/MyComponents/featured/featured.module.css";

export { FeaturedRing } from "@/components/MyComponents/featured/FeaturedRing";
export { featuredSurface, featuredZoom } from "@/components/MyComponents/featured/surface";

type FeaturedBadgeProps = {
  className?: string;
  /** "lime" (default): CTA lime pill. "ink": dark glass pill with a lime edge, for photos next to a lime category pill. */
  tone?: "lime" | "ink";
};

/**
 * Transparent label for a paid highlight. Visible text "Destaque"; the accessible name says it is sponsored.
 * Inside a featured card (`featuredSurface` + FeaturedRing) its shine sweeps once on entering the screen and on hover;
 * it never loops and stays static with prefers-reduced-motion.
 */
export function FeaturedBadge({ className, tone = "lime" }: FeaturedBadgeProps) {
  return (
    <span
      role="note"
      aria-label="Evento em destaque patrocinado"
      title="Evento em destaque patrocinado"
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold leading-none tracking-[0.01em]",
        tone === "ink" ? "border border-transparent bg-[rgb(8_10_20/0.8)] text-white backdrop-blur [&_svg]:text-cta" : "border border-cta-foreground/15 bg-cta text-cta-foreground",
        styles.badge,
        tone === "ink" && styles.badgeInk,
        className,
      )}
    >
      <Sparkles className="size-3 shrink-0" aria-hidden="true" />
      <span aria-hidden="true">Destaque</span>
    </span>
  );
}
