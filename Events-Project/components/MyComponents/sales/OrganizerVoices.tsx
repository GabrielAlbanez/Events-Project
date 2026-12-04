import { Quote } from "lucide-react";
import { ProfileAvatar } from "@/components/MyComponents/ProfileAvatar";
import { Highlight } from "@/components/ui/highlight";
import type { PublicTestimonial } from "@/lib/services/testimonials";

/**
 * Depoimentos reais de organizadores, publicados com autorização e aprovados pela equipe.
 * Sem itens aprovados, a seção não existe: nunca há depoimento inventado ou de exemplo.
 */
export function OrganizerVoices({ items }: { items: PublicTestimonial[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="sales-voices-title" className="space-y-8">
      <div className="max-w-2xl">
        <p className="em-eyebrow">Quem já usa</p>
        <h2 id="sales-voices-title" className="em-title mt-3">O que dizem os <Highlight>organizadores</Highlight></h2>
        <p className="em-subtitle mt-4">Depoimentos enviados por organizadores do EventMap, publicados com autorização de cada um.</p>
      </div>
      <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li key={item.id} className="flex flex-col rounded-[22px] border bg-card p-6 shadow-[var(--em-shadow-card)]">
            <Quote className="size-7 text-cta" aria-hidden="true" />
            <blockquote className="mt-3 flex-1 break-words text-[15px] leading-7">“{item.quote}”</blockquote>
            <div className="mt-5 flex items-center gap-3 border-t pt-4">
              <ProfileAvatar src={item.image} name={item.name} size={44} decorative className="size-11 rounded-full object-cover" fallbackClassName="bg-primary/10 font-semibold text-brand" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{item.name}</p>
                {item.eventName && <p className="truncate text-sm text-muted-foreground">{item.eventName}</p>}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
