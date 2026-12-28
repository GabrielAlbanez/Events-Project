import { z } from "zod";
import { UNTRUSTED, noContacts, str } from "@/lib/ai/features";
import { cityOf, effectiveStatus, formatPrice, formatSchedule, isPending, organizerOf, queueSummary, relativeStart, reviewProblems, sortQueue } from "@/lib/adminReviewQueue";
import { isSearchDay, matchesDay } from "@/lib/discoveryPeriod";
import { REVIEW_SUMMARY } from "@/lib/moderation/timeline";
import { listAdminEvents, type AdminEventRow } from "@/lib/services/adminEvents";
import { countPendingEventReports } from "@/lib/services/eventReports";
import type { Evento, EventTriageSummary } from "@/types";
import { eventStatusLabels } from "@/types/features";

/**
 * Read-only tools of the admin assistant (Mira). Nothing here writes, spends AI quota or calls the model.
 * The caller authenticates the admin before running any tool. Results are plain data that the UI can show as
 * they are; use `forModel` to hand them to the AI, because event text is written by users.
 */
const MAX_PENDING = 5;
const MAX_MATCHES = 8;
const MAX_REASONS = 8;

/** Closed list: the assistant only opens these pages. Paid highlights and tickets stay out on purpose. */
export const adminPages = {
  fila: { href: "/EventsCreated", label: "Fila de revisão" },
  usuarios: { href: "/admin", label: "Usuários" },
  importar: { href: "/admin/eventos-ia", label: "Importar eventos" },
  "uso-ia": { href: "/admin/uso-ia", label: "Uso da IA" },
  crescimento: { href: "/admin/crescimento", label: "Crescimento" },
  "denuncias-eventos": { href: "/admin/reports", label: "Denúncias de eventos" },
  "denuncias-conexoes": { href: "/admin/conexoes-denuncias", label: "Denúncias de conexões" },
  sinalizados: { href: "/admin/sinalizacoes", label: "Conteúdo sinalizado" },
  auditoria: { href: "/admin/auditoria", label: "Auditoria de acesso" },
} as const;
export type AdminPage = keyof typeof adminPages;
const pageIds = Object.keys(adminPages) as [AdminPage, ...AdminPage[]];

const id = z.string().trim().min(1).max(64);
const text = z.string().trim().min(1).max(120);
const oneEvent = z.strictObject({ eventId: id.optional(), name: text.optional() })
  .refine(value => Boolean(value.eventId) !== Boolean(value.name), "Informe o evento pelo id ou pelo nome, só um dos dois.");

/** Parameters of each tool. Unknown fields are refused. */
export const readToolSchemas = {
  queue_summary: z.strictObject({}),
  list_pending: z.strictObject({ afterId: id.optional() }),
  search_events: z.strictObject({
    name: text.optional(), city: text.optional(), organizer: text.optional(),
    date: z.string().refine(isSearchDay, "Use uma data real no formato AAAA-MM-DD.").optional(),
    status: z.enum(["PENDING", "PUBLISHED", "CHANGES_REQUESTED", "CANCELLED", "ENDED"]).optional(),
  }).refine(value => Object.values(value).some(item => item !== undefined), "Informe pelo menos um filtro."),
  get_event_summary: oneEvent,
  get_stored_triage: oneEvent,
  count_pending_reports: z.strictObject({}),
  navigate_admin: z.strictObject({ page: z.enum(pageIds) }),
};
export type ReadToolName = keyof typeof readToolSchemas;
export const isReadTool = (name: string): name is ReadToolName => Object.prototype.hasOwnProperty.call(readToolSchemas, name);

export type EventBrief = { id: string; name: string; status: string; schedule: string; startsIn: string | null; city: string | null; organizer: string };
export type PendingEvent = EventBrief & { problems: string[]; triage: string | null };
export type StoredTriage = { result: string; stale: boolean; reasons: string[]; aiUsed: boolean; createdAt: string };
export type EventDetails = PendingEvent & {
  address: string; price: string; category: string; ageRating: string; description: string; imported: boolean; reviewNote: string;
};

type Found<T> = { status: "ok"; data: T };
/** More than one event fits: the assistant asks which one and proposes nothing. */
export type Ambiguous = { status: "ambiguous"; total: number; candidates: EventBrief[] };
export type Refused = { status: "not_found" | "invalid"; message: string };
export type ReadToolData = {
  queue_summary: { pending: number; imported: number; withProblems: number };
  list_pending: { total: number; remaining: number; events: PendingEvent[] };
  search_events: { total: number; events: EventBrief[] };
  get_event_summary: EventDetails;
  get_stored_triage: { event: EventBrief; triage: StoredTriage | null };
  count_pending_reports: { pending: number };
  navigate_admin: { page: AdminPage; href: string; label: string };
};
export type ReadToolResult<Name extends ReadToolName = ReadToolName> = Found<ReadToolData[Name]> | Ambiguous | Refused;

/** Event text is user input: no links, contacts or invisible characters, and always cut. */
function clean(value: string | null | undefined, max: number): string {
  const safe = str(noContacts((value ?? "").slice(0, max * 4).replace(/\p{Cf}/gu, "")), max * 4);
  return safe.length <= max ? safe : `${safe.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…`;
}
const line = (value: string | null | undefined, max: number) => clean(value, max).replace(/\s+/g, " ");

/** Lowercase, no accents, punctuation as spaces. */
export const fold = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const FILLERS = new Set(["o", "a", "os", "as", "um", "uma", "de", "do", "da", "dos", "das", "e", "em", "no", "na", "evento"]);
/** Every spoken word starts a word of the value: "festival verao" finds "Festival de Verão". Only fillers find nothing. */
function matchesWords(value: string | null | undefined, query: string) {
  const words = fold(query).split(" ").filter(word => word && !FILLERS.has(word));
  const target = ` ${fold(value)}`;
  return words.length > 0 && words.every(word => target.includes(` ${word}`));
}
function matchesCity(address: string | null | undefined, query: string) {
  const city = fold(query.replace(/\s*[,/-]\s*[a-z]{2}$/i, ""));
  return Boolean(city) && ` ${fold(cityOf(address) ?? address)} `.includes(` ${city} `);
}

/** The queue rules read the local clock and the server runs in UTC: this is the admin's wall clock in São Paulo. */
export function saoPauloClock(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(item => item.type === type)?.value);
  return new Date(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
}

const verdicts = ["GREEN", "YELLOW", "RED"] as const;
const trusts = ["NEW", "TESTING", "TRUSTED"] as const;
/** The same row the review screen receives, with `validate` never null. An unknown stored verdict asks for a person. */
function toEvento({ triage, ...row }: AdminEventRow): Evento {
  return {
    ...row, validate: row.validate ?? false,
    triage: triage && { ...triage, verdict: verdicts.find(item => item === triage.verdict) ?? "RED", trust: trusts.find(item => item === triage.trust) ?? "NEW" },
  };
}

/** Same words as the triage badge of the queue. */
const verdictText: Record<EventTriageSummary["verdict"], string> = {
  GREEN: "Publicado automaticamente.", YELLOW: "Devolvido para correção.", RED: "Precisa da sua revisão.",
};
const triageText = (triage: EventTriageSummary) => triage.aiReview ? REVIEW_SUMMARY[triage.aiReview.result] : verdictText[triage.verdict];

type BriefSource = Pick<Evento, "id" | "nome" | "status" | "validate" | "dataInicio" | "dataFim" | "startTime" | "endereco" | "organizerName" | "user">;
export function toBrief(event: BriefSource, now: Date): EventBrief {
  return {
    id: event.id, name: line(event.nome, 120) || "Evento sem nome", status: eventStatusLabels[effectiveStatus(event)],
    schedule: line(formatSchedule(event), 60), startsIn: relativeStart(event, now)?.label ?? null,
    city: line(cityOf(event.endereco), 60) || null, organizer: line(organizerOf(event), 80),
  };
}
function toPending(event: Evento, now: Date): PendingEvent {
  const outdated = event.triage?.aiReview?.stale ? " O evento mudou depois dessa análise." : "";
  return { ...toBrief(event, now), problems: reviewProblems(event, now).map(problem => problem.label), triage: event.triage ? triageText(event.triage) + outdated : null };
}
function toDetails(event: Evento, now: Date): EventDetails {
  return {
    ...toPending(event, now), address: line(event.endereco, 160), price: line(formatPrice(event), 40), category: line(event.category, 40),
    ageRating: line(event.ageRating, 40), description: clean(event.descricao, 600), imported: Boolean(event.aiImport), reviewNote: clean(event.reviewNote, 300),
  };
}
const toStoredTriage = (triage: EventTriageSummary): StoredTriage => ({
  result: triageText(triage), stale: triage.aiReview?.stale ?? false,
  reasons: triage.reasons.slice(0, MAX_REASONS).map(reason => line(reason, 200)), aiUsed: triage.aiUsed, createdAt: triage.createdAt,
});

export type ReadToolDeps = { listEvents: () => Promise<AdminEventRow[]>; countReports: () => Promise<number> };
const services: ReadToolDeps = { listEvents: listAdminEvents, countReports: countPendingEventReports };

/** One set per conversation turn: the events are loaded at most once. Database errors go to the caller. */
export function createReadTools(deps: ReadToolDeps = services, instant: Date = new Date()) {
  const now = saoPauloClock(instant);
  let loaded: Promise<Evento[]> | undefined;
  /** Same order as the pending queue on the screen: what happens first comes first. */
  const events = () => loaded ??= deps.listEvents().then(rows => sortQueue(rows.map(toEvento), "eventDate", now));

  async function findOne({ eventId, name }: z.infer<typeof oneEvent>): Promise<Found<Evento> | Ambiguous | Refused> {
    const all = await events();
    const matches = all.filter(event => eventId ? event.id === eventId : matchesWords(event.nome, name ?? ""));
    if (!matches.length) return { status: "not_found", message: "Nenhum evento encontrado." };
    if (matches.length > 1) return { status: "ambiguous", total: matches.length, candidates: matches.slice(0, MAX_MATCHES).map(event => toBrief(event, now)) };
    return { status: "ok", data: matches[0] };
  }

  const handlers: { [Name in ReadToolName]: (params: z.infer<(typeof readToolSchemas)[Name]>) => Promise<ReadToolResult<Name>> } = {
    queue_summary: async () => ({ status: "ok", data: queueSummary(await events(), now) }),
    async list_pending({ afterId }) {
      const all = await events();
      const start = afterId ? all.findIndex(event => event.id === afterId) : -1;
      if (afterId && start < 0) return { status: "not_found", message: "Esse evento não está mais na lista. Comece de novo pelo início da fila." };
      const next = all.slice(start + 1).filter(isPending);
      const page = next.slice(0, MAX_PENDING);
      return { status: "ok", data: { total: all.filter(isPending).length, remaining: next.length - page.length, events: page.map(event => toPending(event, now)) } };
    },
    async search_events({ name, city, date, status, organizer }) {
      const matches = (await events()).filter(event =>
        (!name || matchesWords(event.nome, name)) && (!city || matchesCity(event.endereco, city)) && (!date || matchesDay(event, date))
        && (!status || effectiveStatus(event) === status) && (!organizer || matchesWords(event.organizerName, organizer) || matchesWords(event.user?.name, organizer)));
      return { status: "ok", data: { total: matches.length, events: matches.slice(0, MAX_MATCHES).map(event => toBrief(event, now)) } };
    },
    async get_event_summary(params) {
      const found = await findOne(params);
      return found.status === "ok" ? { status: "ok", data: toDetails(found.data, now) } : found;
    },
    async get_stored_triage(params) {
      const found = await findOne(params);
      if (found.status !== "ok") return found;
      const { triage } = found.data;
      return { status: "ok", data: { event: toBrief(found.data, now), triage: triage ? toStoredTriage(triage) : null } };
    },
    count_pending_reports: async () => ({ status: "ok", data: { pending: await deps.countReports() } }),
    navigate_admin: async ({ page }) => ({ status: "ok", data: { page, ...adminPages[page] } }),
  };

  /** `params` comes from the model or from a shortcut button, so it is always validated here. */
  async function run<Name extends ReadToolName>(name: Name, params?: unknown): Promise<ReadToolResult<Name>>;
  async function run(name: string, params?: unknown): Promise<ReadToolResult>;
  async function run(name: string, params: unknown = {}): Promise<ReadToolResult> {
    if (!isReadTool(name)) return { status: "invalid", message: "Ferramenta desconhecida." };
    const parsed = readToolSchemas[name].safeParse(params);
    if (!parsed.success) return { status: "invalid", message: parsed.error.issues[0]?.message ?? "Parâmetros inválidos." };
    const handler = handlers[name] as (input: unknown) => Promise<ReadToolResult>;
    return handler(parsed.data);
  }
  return { run };
}

/** Text for the model: the result as data between delimiters. Quotes inside it are swapped, so no event text can close them. */
export function forModel(result: ReadToolResult | Ambiguous | Refused): string {
  const data = JSON.stringify(result, (_key, value: unknown) => typeof value === "string" ? value.replace(/"/g, "'") : value);
  return `${UNTRUSTED}\n"""\n${data}\n"""`;
}
