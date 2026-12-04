import { MapPin, Tag } from "lucide-react";
import { eventInstant } from "@/lib/eventTime";
import { HomeEventImage } from "@/components/MyComponents/home/HomeEventImage";
import { FeaturedBadge } from "@/components/MyComponents/FeaturedBadge";
import { FeaturedRing } from "./FeaturedRing";
import styles from "./featured.module.css";

/** Public fields of the event shown in the preview (all optional except the name). */
export type FeaturedPreviewEvent = {
  nome: string;
  banner?: string | null;
  category?: string | null;
  dataInicio?: string | null;
  startTime?: string | null;
  timezone?: string | null;
  endereco?: string | null;
};

function dayMonth(event: FeaturedPreviewEvent) {
  const date = event.dataInicio ? eventInstant(event.dataInicio, event.startTime, event.timezone || undefined) : null;
  if (!date) return null;
  const timeZone = event.timezone || "America/Sao_Paulo";
  return {
    day: new Intl.DateTimeFormat("pt-BR", { day: "2-digit", timeZone }).format(date),
    month: new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone }).format(date).replace(".", ""),
  };
}

function MiniCard({ event, featured }: { event: FeaturedPreviewEvent; featured: boolean }) {
  const date = dayMonth(event);
  return <div className={featured ? `${styles.miniCard} ${styles.surface}` : styles.miniCard}>
    {featured && <FeaturedRing />}
    <div className={styles.miniMedia}>
      <div className={`absolute inset-0 ${styles.zoom}`}><HomeEventImage banner={event.banner} category={event.category} index={0} sizes="(max-width: 640px) 45vw, 260px" className={styles.miniImage} /></div>
      {(featured || event.category) && <span className={styles.miniPills}>
        {featured && <FeaturedBadge tone="ink" />}
        {event.category && <span className="inline-flex min-w-0 max-w-full items-center gap-1 truncate rounded-full bg-cta px-2 py-1 text-[10.5px] font-bold leading-none text-cta-foreground"><Tag className="size-3 shrink-0" aria-hidden="true" /><span className="truncate">{event.category}</span></span>}
      </span>}
    </div>
    <div className={styles.miniBody}>
      {date && <span className={styles.miniDate} aria-hidden="true"><strong>{date.day}</strong><span>{date.month}</span></span>}
      <div className="min-w-0 flex-1">
        <p className={styles.miniTitle}>{event.nome}</p>
        <p className={styles.miniPlace}><MapPin className="size-3 shrink-0" aria-hidden="true" /><span>{event.endereco || "Local a confirmar"}</span></p>
      </div>
    </div>
  </div>;
}

/**
 * Side-by-side "Normal" vs "Com destaque" card, built from the same card styles the public pages use,
 * so organizers see what the paid highlight adds before buying. Decorative copies: not links.
 */
export function FeaturedComparison({ event, className = "" }: { event: FeaturedPreviewEvent; className?: string }) {
  return <div className={`${styles.compare} ${className}`} data-featured-preview>
    <div className={styles.compareColumn}>
      <p className={styles.compareLabel}>Normal</p>
      <MiniCard event={event} featured={false} />
    </div>
    <div className={styles.compareColumn}>
      <p className={styles.compareLabel} data-featured="true">Com destaque</p>
      <MiniCard event={event} featured />
    </div>
  </div>;
}
