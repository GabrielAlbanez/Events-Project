import Image from "next/image";

/**
 * Frosted surfaces for banners and the notification center. The solid card colour is the
 * fallback; translucency and blur only apply where backdrop-filter is supported.
 */
export const glassSurface =
  "border border-white/60 bg-card text-card-foreground shadow-[0_18px_50px_-18px_rgb(15_23_42/0.45)] supports-[backdrop-filter]:bg-card/70 supports-[backdrop-filter]:backdrop-blur-2xl supports-[backdrop-filter]:backdrop-saturate-[1.8] dark:border-white/10 dark:shadow-[0_18px_50px_-18px_rgb(0_0_0/0.8)]";

/** Small EventMap app mark used in banner headers (decorative: the "EventMap" label sits next to it). */
export function NotificationAppMark({ className = "size-5" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden rounded-[6px] bg-white ring-1 ring-black/5 ${className}`}>
      <Image src="/branding/eventmap-logo-clean.svg" alt="" width={20} height={20} className="size-full object-contain p-[2px]" />
    </span>
  );
}
