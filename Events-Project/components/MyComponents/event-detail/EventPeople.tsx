import type { ReactNode } from "react";
import { Users } from "lucide-react";
import { ProfileAvatar } from "@/components/MyComponents/ProfileAvatar";
import { peopleLabel } from "@/lib/eventDetail";
import { detailCard } from "./surface";

type EventPeopleProps = { confirmed: number; going: boolean; viewer: { name: string; image: string | null }; children?: ReactNode };

/** "Quem vai": the real count and, when registered, the visitor's own photo. Other people's photos are not public, so none is shown. */
export function EventPeople({ confirmed, going, viewer, children }: EventPeopleProps) {
  const label = peopleLabel(confirmed, going);
  if (!label && !children) return null;
  return <section aria-labelledby="event-people-title" data-event-people>
    <h2 id="event-people-title" className="mb-3 text-[22px] font-bold tracking-[-0.025em]">Quem vai</h2>
    {label && <p className={`${detailCard} mb-3 flex items-center gap-3 font-medium`}>
      <span aria-hidden="true" className="flex shrink-0 -space-x-2">
        {going && <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-full border-2 border-background bg-muted dark:border-card"><ProfileAvatar src={viewer.image} name={viewer.name} size={40} className="h-full w-full rounded-full object-cover" /></span>}
        {(!going || confirmed > 1) && <span className="grid h-10 w-10 place-items-center rounded-full border-2 border-background bg-cta text-cta-foreground dark:border-card"><Users className="h-4 w-4" /></span>}
      </span>
      <span className="min-w-0">{label}</span>
    </p>}
    {/* Same block used in the map drawer: only its frame follows this page. */}
    {children && <div className="[&>section]:rounded-[20px] [&>section]:border-0 [&>section]:bg-muted/70 [&>section]:shadow-none dark:[&>section]:bg-card [&_svg]:text-foreground">{children}</div>}
  </section>;
}
