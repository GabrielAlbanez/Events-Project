/** Themes of post-event comments, counted on the server. No comment leaves the site and none is shown here. */
export interface FeedbackTheme { label: string; praised: number; criticized: number }
export const FEEDBACK_MIN_COMMENTS = 5;
/** A theme needs this many people, so one comment never becomes a theme. */
const MIN_PEOPLE = 2;

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const THEMES: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "Som e música", pattern: /\b(som|musica|musicas|banda|dj|playlist|audio|microfone|acustica)\b/ },
  { label: "Atrações e conteúdo", pattern: /\b(atracao|atracoes|show|shows|palestra\w*|artista\w*|conteudo|programacao|apresentac\w+)\b/ },
  { label: "Filas e entrada", pattern: /\b(fila|filas|entrada|portaria|check-?in|demora\w*|espera)\b/ },
  { label: "Comida e bebida", pattern: /\b(comida|bebida|bebidas|bar|lanche|cerveja|agua|alimentacao|food)\b/ },
  { label: "Preço", pattern: /\b(preco|precos|caro|cara|caros|barato|barata|valor)\b/ },
  { label: "Local e estrutura", pattern: /\b(local|espaco|lugar|estrutura|banheiro\w*|cadeira\w*|calor|quente|apertado|lotado|estacionamento)\b/ },
  { label: "Atendimento e equipe", pattern: /\b(atendimento|equipe|staff|organizac\w+|educad\w+|gentil|atencios\w+|recepcao)\b/ },
  { label: "Segurança", pattern: /\b(seguranca|segurancas|insegur\w+|briga|brigas|roubo|furto)\b/ },
  { label: "Horário", pattern: /\b(atras\w+|pontual\w*|horario|comecou tarde|acabou cedo)\b/ },
  { label: "Acessibilidade", pattern: /\b(acessibilidade|acessivel|rampa|cadeirante\w*|libras)\b/ },
];

/** A rating of 4 or 5 counts as praise, 1 or 2 as criticism; 3 is neutral. */
export function feedbackThemes(rows: ReadonlyArray<{ rating: number; comment: string }>): FeedbackTheme[] | null {
  const comments = rows.filter(row => row.comment.trim().length >= 3);
  if (comments.length < FEEDBACK_MIN_COMMENTS) return null;
  return THEMES.map(({ label, pattern }) => {
    const mine = comments.filter(row => pattern.test(plain(row.comment)));
    return { label, praised: mine.filter(row => row.rating >= 4).length, criticized: mine.filter(row => row.rating <= 2).length };
  }).filter(theme => theme.praised + theme.criticized >= MIN_PEOPLE).sort((a, b) => (b.praised + b.criticized) - (a.praised + a.criticized) || a.label.localeCompare(b.label, "pt-BR")).slice(0, 6);
}
