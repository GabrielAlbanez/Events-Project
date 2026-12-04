import type { ReactNode } from "react";
import { Highlight } from "@/components/ui/highlight";
import { cn } from "@/lib/utils";
import styles from "./Landing.module.css";

type ChapterProps = {
  id: string;
  index: number;
  label: string;
  title: string;
  /** Palavra do título com o grifo lima (uma por título); precisa aparecer exatamente em `title`. */
  highlight?: string;
  lead: string;
  /** Ritmo de cor da página: claro, claro com tom azul ou faixa escura (escura nos dois temas). */
  tone?: "default" | "tint" | "dark";
  children: ReactNode;
};

function ChapterTitle({ title, highlight }: { title: string; highlight?: string }) {
  const at = highlight ? title.indexOf(highlight) : -1;
  if (!highlight || at < 0) return <>{title}</>;
  const rest = title.slice(at + highlight.length);
  // A pontuação logo depois do grifo fica na mesma linha (sem quebrar antes da vírgula ou do ponto).
  const punctuation = rest.match(/^[,.;:!?]+/)?.[0] ?? "";
  return (
    <>
      {title.slice(0, at)}
      <span className="whitespace-nowrap"><Highlight>{highlight}</Highlight>{punctuation}</span>
      {rest.slice(punctuation.length)}
    </>
  );
}

/** Capítulo da história: marcador numerado com trilha de rota, título e a experiência interativa. */
export function LandingChapter({ id, index, label, title, highlight, lead, tone = "default", children }: ChapterProps) {
  const headingId = `${id}-titulo`;
  return (
    <section id={id} className={cn(styles.chapter, tone === "tint" && styles.chapterTint, tone === "dark" && cn(styles.chapterDark, styles.darkBand))} aria-labelledby={headingId}>
      <div className={styles.container}>
        <header className={cn(styles.chapterHead, styles.reveal)}>
          <p className={styles.chapterMark}>
            <span className={styles.chapterNumber} aria-hidden="true">{String(index).padStart(2, "0")}</span>
            <span className={styles.chapterTrail} aria-hidden="true" />
            {label}
          </p>
          <h2 id={headingId} className={styles.h2}><ChapterTitle title={title} highlight={highlight} /></h2>
          <p className={styles.chapterLead}>{lead}</p>
        </header>
        {children}
      </div>
    </section>
  );
}
