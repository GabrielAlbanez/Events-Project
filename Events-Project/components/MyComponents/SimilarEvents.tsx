import Link from "next/link";
import { CalendarDays, Clock, MapPin, Navigation, Sparkles, Tag, UserRound, Users, type LucideIcon } from "lucide-react";
import type { RecommendedEvent } from "@/lib/eventRecommendations";
import { EventDateBlock } from "@/components/MyComponents/EventDateBlock";
import { EventArtwork } from "@/components/MyComponents/EventArtwork";

function formatPrice(event: RecommendedEvent["event"]): string {
  if (event.isFree) return "Entrada gratuita";
  return typeof event.priceCents === "number" && event.priceCents > 0
    ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(event.priceCents / 100)
    : "Consulte ingressos";
}

/** Icon for the reason strings produced by `rankSimilarEvents`; unknown reasons fall back to Sparkles. */
function reasonIcon(reason: string): LucideIcon {
  if (/organizador/i.test(reason)) return UserRound;
  if (/^Mesma categoria/i.test(reason)) return Tag;
  if (/^(No mesmo local|A cerca de|Perto de)/i.test(reason)) return Navigation;
  if (/salv/i.test(reason)) return Users;
  return Sparkles;
}

/** Decorative header tile: two four-point stars in the highlight ink. */
function SparkTile() {
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-cta/20 text-[color:var(--em-highlight-ink)] dark:bg-cta/15" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M10 3c.5 4.2 2.3 6 6.5 6.5-4.2.5-6 2.3-6.5 6.5-.5-4.2-2.3-6-6.5-6.5C7.7 9 9.5 7.2 10 3Z" />
        <path fill="currentColor" d="M18 13.5c.3 2.2 1.2 3.1 3.5 3.5-2.3.4-3.2 1.3-3.5 3.5-.3-2.2-1.2-3.1-3.5-3.5 2.3-.4 3.2-1.3 3.5-3.5Z" />
      </svg>
    </span>
  );
}

/**
 * Presentational "Eventos parecidos" block for the event page. Renders nothing without items,
 * so the page never shows an empty or invented section. Works as a Server Component.
 * Mobile shows a scroll-snap carousel; from `sm` it becomes a grid.
 */
export function SimilarEvents({ items, title = "Eventos parecidos" }: { items: RecommendedEvent[]; title?: string }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="similar-events-title" className="min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <SparkTile />
          <div className="min-w-0">
            <h2 id="similar-events-title" className="text-xl font-bold tracking-[-0.025em]">{title}</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">Selecionados pela categoria, pelo organizador, pela distância ou por quem também salvou.</p>
          </div>
        </div>
        <Link href="/EventsCreated" className="inline-flex min-h-11 items-center rounded-full text-sm font-semibold text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">Ver agenda completa <span aria-hidden="true">&nbsp;→</span></Link>
      </div>
      <ul aria-label={title} className="-mx-4 mt-3 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
        {items.map(({ event, reason }) => {
          const ReasonIcon = reasonIcon(reason);
          return (
            <li key={event.id} className="em-motion-lift w-[80%] min-w-0 shrink-0 snap-start overflow-hidden rounded-[20px] bg-muted/70 hover:shadow-[var(--em-shadow-elevated)] dark:bg-card sm:w-auto">
              <Link href={"/eventos/" + encodeURIComponent(event.id)} className="group flex h-full min-w-0 flex-col rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <div className="relative aspect-[16/10] shrink-0 overflow-hidden bg-muted">
                  {event.banner
                    ? <EventArtwork src={event.banner} loading="lazy" className="h-full w-full" imgClassName="motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out motion-safe:group-focus-visible:scale-[1.04] [@media(hover:hover)_and_(pointer:fine)]:motion-safe:group-hover:scale-[1.04]" />
                    : <div className="flex h-full items-center justify-center text-muted-foreground"><CalendarDays className="h-10 w-10" aria-hidden="true" /></div>}
                  <EventDateBlock date={event.dataInicio} size="sm" className="absolute left-3 top-3" />
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <p className="inline-flex max-w-full items-center gap-1.5 self-start rounded-full bg-foreground/10 px-2.5 py-1 text-xs font-medium leading-4 text-foreground">
                    <ReasonIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="line-clamp-1 break-words">{reason}</span>
                  </p>
                  <h3 className="line-clamp-2 min-h-12 break-words text-[17px] font-bold leading-6 tracking-[-0.02em]">{event.nome}</h3>
                  <p className="flex items-center gap-2 text-sm text-muted-foreground"><Clock className="h-4 w-4 shrink-0" aria-hidden="true" />{event.startTime ? "Às " + event.startTime : "Horário a confirmar"}</p>
                  <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="line-clamp-1 break-words">{event.endereco || "Local a confirmar"}</span></p>
                  <div className="mt-auto flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    {event.isFree
                      ? <span className="inline-flex rounded-full border border-cta-foreground/15 bg-cta px-2.5 py-1 text-xs font-semibold text-cta-foreground">{formatPrice(event)}</span>
                      : <span className="text-sm font-medium">{formatPrice(event)}</span>}
                    <span className="inline-flex min-h-10 items-center rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground group-hover:brightness-105">Ver evento <span aria-hidden="true">&nbsp;→</span></span>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
