import type { ProgramItem } from "@/lib/eventProgram";
import { detailCard } from "./surface";

/** Activities saved by the organizer. Renders nothing without them. */
export function EventProgram({ items }: { items: ProgramItem[] }) {
  if (!items.length) return null;
  return <section aria-labelledby="event-program-title" className="max-sm:order-1">
    <h2 id="event-program-title" className="mb-3 text-[22px] font-bold tracking-[-0.025em]">Programação</h2>
    <ol className={`${detailCard} divide-y divide-border py-1 sm:py-2`}>{items.map(item => <li key={item.id} className="flex items-baseline gap-4 py-3">
      <time dateTime={item.iso} className="min-w-14 max-w-[45%] shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">{item.when}</time>
      <span className="min-w-0 flex-1 break-words font-medium leading-6">{item.title}</span>
      {item.status !== "UPCOMING" && <span className={item.status === "LIVE" ? "shrink-0 rounded-full bg-cta px-2.5 py-1 text-xs font-bold leading-4 text-cta-foreground" : "shrink-0 text-xs font-medium text-muted-foreground"}>{item.status === "LIVE" ? "Agora" : "Encerrada"}</span>}
    </li>)}</ol>
  </section>;
}
