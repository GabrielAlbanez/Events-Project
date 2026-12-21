"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { bannerSource, isExternalImage } from "@/lib/eventDetail";
import { EventSlot } from "./EventDetailProvider";
import { heroControl } from "./heroControl";

type EventHeroProps = { name: string; banner: string | null | undefined };

/** Top of the event page: a blurred copy of the artwork behind the whole, uncropped image. Fixed height, so nothing jumps while it loads. */
export function EventHero({ name, banner }: EventHeroProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const candidate = bannerSource(banner);
  const source = candidate && candidate !== failed ? candidate : null;
  const external = source ? isExternalImage(source) : false;
  // An image that failed before hydration never fires onError in React.
  const check = (image: HTMLImageElement | null) => { if (image?.complete && image.naturalWidth === 0 && candidate) setFailed(candidate); };
  return <section aria-label="Imagem e atalhos do evento" data-event-hero className={`relative isolate -mx-4 overflow-hidden sm:-mx-6 lg:-mx-10 ${source ? "h-[clamp(272px,72vw,340px)] sm:h-[400px] lg:h-[440px]" : "h-[76px]"}`}>
    {source && <div className="absolute inset-0">
      <Image src={source} alt="" aria-hidden="true" fill sizes="96px" quality={40} unoptimized={external} className="pointer-events-none scale-110 object-cover blur-[28px] brightness-50" />
      <div className="absolute inset-x-4 bottom-5 top-[68px] flex items-center justify-center sm:inset-x-6 sm:bottom-8 lg:inset-x-44 lg:top-8">
        <Image ref={check} src={source} alt={`Imagem de divulgação: ${name}`} width={1200} height={675} priority sizes="(min-width: 1024px) 960px, 100vw" unoptimized={external} onError={() => setFailed(candidate)} className="h-auto max-h-full w-auto max-w-full rounded-[18px] shadow-[0_18px_44px_-14px_rgb(0_0_0/0.75)]" />
      </div>
    </div>}
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background to-transparent" />
    <div className="absolute inset-x-0 top-0 mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-3 sm:px-6 lg:pt-4 min-[1200px]:px-0">
      <Link href="/EventsCreated" className={`${heroControl} px-4`}><ArrowLeft aria-hidden="true" className="h-4 w-4" />Agenda</Link>
      <EventSlot name="hero" className="flex min-h-11 min-w-[96px] justify-end gap-2" />
    </div>
  </section>;
}
