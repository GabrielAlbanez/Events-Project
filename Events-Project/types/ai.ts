/** Shapes shared by the Gemini helpers (lib/ai), their actions/routes and the UI. */

export type AiResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** 1. Fields suggested from a loose text or a poster. Every field is optional: the organizer reviews all of them. */
export interface EventDraftSuggestion {
  nome?: string;
  descricao?: string;
  category?: string;
  /** YYYY-MM-DD */
  dataInicio?: string;
  dataFim?: string;
  /** HH:mm */
  startTime?: string;
  endTime?: string;
  endereco?: string;
  isFree?: boolean;
  /** Reais with comma, as the form expects (e.g. "25,00"). */
  price?: string;
  organizerName?: string;
  ageRating?: string;
  LinkParaCompraIngresso?: string;
}

/** 2. Ready-to-paste promotion texts; the event link is appended by the server. */
export interface PromoCopy { instagram: string; whatsapp: string; stories: string[] }

/** 3. Tips before sending the event. */
export interface EventTips { tips: string[]; imageMatches: boolean | null; aiUsed: boolean }

/** 4. Natural-language search turned into the home filters (URL params q, periodo, dia, categoria, gratis, preco). */
export interface SearchIntent {
  q: string;
  /** Words with the same meaning as q ("balada" → "festa", "dj"), used only to find real events. */
  termos: string[];
  periodo: "todos" | "hoje" | "fim-de-semana" | "mes";
  /**
   * One asked day, YYYY-MM-DD ("sexta" → next Friday in São Paulo), or "" / absent. When set, periodo is "todos".
   * Always read from the text by code (lib/ai/searchDay), on every request: never asked to the model, never cached.
   */
  dia?: string;
  categoria: string;
  /** One of the cities of the loaded agenda, "" when not asked. */
  cidade: string;
  gratis: boolean;
  /** Maximum price in reais, "" when not asked. */
  preco: string;
  nearMe: boolean;
  /** Short sentence telling the person how the search was understood. */
  understood: string;
}

/** 5. Three-line summary at the top of the event page. */
export interface EventSummary { what: string; forWho: string; bring: string }

/** "Pergunte sobre o evento": `answered` is false when the announcement does not say. */
export interface EventAnswer { answer: string; answered: boolean }

/**
 * "Achar meu rolê": 1 to 3 real events that pass every asked filter, soonest first. The subject and city come from the
 * same reading as the AI search (searchWithAi); days, times and prices from the request. Every field comes from the database
 * (`reason` is kept for older clients and is always "").
 * `startDay`/`endDay` are calendar days in São Paulo (YYYY-MM-DD, "" when unknown); `cover` is the banner of the
 * published event ("" when it has none).
 */
export interface OutingStop { id: string; name: string; category: string; dateLabel: string; timeLabel: string; place: string; priceLabel: string; reason: string; startDay: string; endDay: string; cover: string }
/** A button of an empty result: `text` is sent again as a new request. */
export interface OutingSuggestion { label: string; text: string }
/** A real event close to an empty request, with what differs from it ("outro tema", "outra data", "R$ 120,00"): same rule as the AI search. */
export interface OutingSimilar extends OutingStop { differences: string[] }
/**
 * `understood` lists the filters applied. Without events, `message` says what was not found and `similar` lists up to
 * 3 close events, apart from the result. `suggestions` is kept for older clients (the server no longer sends it).
 */
export interface OutingPlan { understood: string; stops: OutingStop[]; message?: string; similar?: OutingSimilar[]; suggestions?: OutingSuggestion[] }

/** Automatic translation of a published event. */
export type TranslationLang = "en" | "es";
export interface EventTranslationText { title: string; description: string }

/** Results page: what to try next for one of the organizer's events. */
export interface OrganizerTip { eventId: string; eventName: string; problem: string; action: string }

/** Admin usage panel. Counts only. */
export interface AiUsageCount { requests: number; ok: number; failed: number; backup: number }
export interface AiUsageReport {
  providers: { gemini: boolean; groq: boolean };
  features: Array<{ id: string; label: string; today: AiUsageCount; week: AiUsageCount; limit: { used: number; max: number } | null }>;
  /** Last 7 days (UTC), oldest first. */
  days: Array<{ day: string } & AiUsageCount>;
}
