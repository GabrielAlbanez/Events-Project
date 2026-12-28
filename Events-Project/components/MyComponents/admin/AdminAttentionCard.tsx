import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";

/** The only card with a background color on /admin. It has no number: the page does not load the review queue, so it cannot know one. */
export function AdminAttentionCard() {
  return <section aria-labelledby="admin-attention">
    <h2 id="admin-attention" className="mb-3 text-sm font-semibold text-foreground">Precisa de você</h2>
    <Link href="/EventsCreated" className="group flex min-h-[84px] items-center gap-4 rounded-[var(--em-radius-card)] border border-primary/30 bg-primary/[.08] p-4 transition-[transform,box-shadow,border-color] duration-150 hover:border-primary/60 hover:shadow-[var(--em-shadow-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[.99] motion-reduce:transition-none dark:bg-primary/[.14] sm:px-6">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--em-radius-tile)] bg-primary text-primary-foreground"><ClipboardCheck className="h-5 w-5" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1"><span className="block text-lg font-semibold leading-6 text-foreground">Revisar eventos</span><span className="mt-0.5 block text-sm leading-5 text-muted-foreground">Veja o que chegou e aprove, peça ajuste ou recuse.</span></span>
      <ArrowRight className="h-5 w-5 shrink-0 text-brand transition-transform duration-150 motion-safe:group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
    </Link>
  </section>;
}
