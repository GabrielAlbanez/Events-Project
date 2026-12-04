import { Quote } from "lucide-react";
import { ProfileAvatar } from "@/components/MyComponents/ProfileAvatar";
import { Highlight } from "@/components/ui/highlight";
import type { PublicTestimonial } from "@/lib/services/testimonials";
import { cn } from "@/lib/utils";
import styles from "./Landing.module.css";

/**
 * Prova social: depoimentos reais de organizadores, enviados com autorização e aprovados pela equipe.
 * Sem itens aprovados (ou se a leitura falhar), a seção não existe: nunca há depoimento de exemplo.
 */
export function LandingVoices({ items }: { items: PublicTestimonial[] }) {
  if (items.length === 0) return null;
  return (
    <section id="depoimentos" className={cn(styles.section, styles.voices, styles.darkBand)} aria-labelledby="depoimentos-titulo">
      <div className={styles.container}>
        <header className={cn(styles.voicesHead, styles.reveal)}>
          <p className={styles.eyebrowStage}>Quem já usa</p>
          <h2 id="depoimentos-titulo" className={styles.h2}>Quem organiza, <span className="whitespace-nowrap"><Highlight>recomenda</Highlight>.</span></h2>
          <p className={styles.chapterLead}>Depoimentos de organizadores do EventMap, publicados com autorização de cada um.</p>
        </header>
        <ul className={styles.voicesList}>
          {items.map(item => (
            <li key={item.id} className={styles.voiceCard}>
              <Quote size={26} className={styles.voiceMark} aria-hidden="true" />
              <blockquote className={styles.voiceQuote}>“{item.quote}”</blockquote>
              <div className={styles.voiceAuthor}>
                <ProfileAvatar src={item.image} name={item.name} size={44} decorative className={styles.voiceAvatar} fallbackClassName={styles.voiceAvatarFallback} />
                <span className={styles.voiceWho}>
                  <strong>{item.name}</strong>
                  {item.eventName && <span>{item.eventName}</span>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
