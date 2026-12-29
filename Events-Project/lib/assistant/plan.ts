import { z } from "zod";
import type { AiReviewResult } from "@/types/triage";
import type { PlanProgress } from "@/types/assistant";

/**
 * A plan is one confirmed order with steps: searching for new events, reviewing them with AI, or both.
 * Its state lives in the `snapshot` of the AdminAssistantAction row, so a reload does not lose it. This file has no
 * database and no AI: it only counts and writes the sentences, so every number on the screen comes from the steps.
 */
export const REVIEW_MAX = 10;
export const IMPORT_MAX = 5;

const results = ["approved", "check", "risk", "expired"] as const satisfies readonly AiReviewResult[];
const planEventSchema = z.object({
  id: z.string(), name: z.string(),
  /** `gone`: it left the review queue before its turn, so trying again is of no use. */
  state: z.enum(["waiting", "running", "done", "failed", "gone"]),
  result: z.enum(results).optional(),
});
const searchSchema = z.union([
  z.object({ error: z.string() }),
  z.object({ created: z.number(), existing: z.number(), leftOut: z.number(), partial: z.boolean(), sourceDown: z.boolean() }),
]);
export const planSchema = z.object({
  kind: z.literal("plan"),
  /** The events get an AI review. False for a search alone: they are only the ones it created. */
  review: z.boolean(),
  events: z.array(planEventSchema),
  search: searchSchema.optional(),
  /** Last time that something moved (ISO). */
  at: z.string(),
  /** Why the review ended before the last event: out of quota, for example. */
  stopped: z.string().optional(),
  via: z.enum(["voice", "button"]).optional(),
});
export type PlanEvent = z.infer<typeof planEventSchema>;
export type PlanSearch = z.infer<typeof searchSchema>;
export type PlanState = z.infer<typeof planSchema>;
export type ImportParams = { city: string; maxPerRun: number; thenReview: boolean };

const many = (total: number, one: string, more: string) => `${total} ${total === 1 ? one : more}`;
const list = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
const NAMES_SHOWN = 3;
const named = (events: PlanEvent[]) => {
  const names = events.slice(0, NAMES_SHOWN).map(event => event.name);
  return events.length > NAMES_SHOWN ? `${names.join(", ")} e mais ${events.length - NAMES_SHOWN}` : list(names);
};
const RESULTS: Record<AiReviewResult, string> = { approved: "sem pontos de atenção", check: "com pontos a conferir", risk: "com sinais de risco", expired: "com a data já passada" };
export const reviewLabel = (result: AiReviewResult): string => RESULTS[result];

export const newPlan = (review: boolean, events: Array<{ id: string; name: string }>, now: Date): PlanState => ({
  kind: "plan", review, events: events.map(({ id, name }) => ({ id, name, state: "waiting" })), at: now.toISOString(),
});
const inState = (plan: PlanState, ...states: PlanEvent["state"][]) => plan.events.filter(event => states.includes(event.state));
/** Events that still need a review and can get one. */
export const leftovers = (plan: PlanState): PlanEvent[] => plan.review ? inState(plan, "waiting", "running", "failed") : [];

/** What the admin reads and hears before confirming. */
export function importCard({ city, maxPerRun, thenReview }: ImportParams) {
  const upTo = many(maxPerRun, "evento", "eventos");
  return {
    title: thenReview ? "Plano em 2 etapas" : "Buscar eventos novos",
    steps: [`Buscar até ${upTo} em ${city} (fontes públicas)`, ...(thenReview ? ["Analisar cada evento criado com IA"] : [])],
    effect: "Nada será publicado. Eles ficam na fila de revisão.",
    text: `Vou buscar até ${upTo} em ${city} nas fontes públicas e criar como pendentes${thenReview ? ", e analisar cada um com IA" : ""}. Nada é publicado. Confirma?`,
  };
}
export function reviewCard(names: string[]) {
  const what = names.length === 1 ? "1 evento pendente" : `${names.length} eventos pendentes`;
  return {
    title: "Analisar com IA",
    steps: names,
    effect: "Isso usa a cota de IA. Nada é publicado.",
    text: `Vou analisar com IA ${what}: ${list(names)}. Isso usa a cota de IA. Nada é publicado. Confirma?`,
  };
}

/**
 * The short text of the log row. It also tells one step from the next: two requests for the same step read the same
 * text and only one of them can replace it, so it must change every time the plan moves.
 */
export function planResult(plan: PlanState): string {
  const { search } = plan;
  const parts: string[] = [];
  if (search) parts.push("error" in search ? search.error : `${many(search.created, "criado", "criados")}, ${search.existing} já ${search.existing === 1 ? "existia" : "existiam"}`);
  if (plan.review && plan.events.length) {
    const running = plan.events.findIndex(event => event.state === "running"), total = plan.events.length;
    const missed = inState(plan, "failed", "gone").length;
    parts.push(running >= 0 ? `analisando ${running + 1} de ${total}` : `analisados ${inState(plan, "done").length} de ${total}${missed ? `, ${missed} sem análise` : ""}`);
  }
  if (plan.stopped) parts.push(plan.stopped);
  return parts.join("; ");
}

/** The plan did something that stays: false closes the row as FAILED. */
export const planWorked = (plan: PlanState): boolean => plan.search ? !("error" in plan.search) : inState(plan, "done").length > 0;

/** `review` is the state of the review line; without it, the plan ended and the numbers tell. */
function linesOf(plan: PlanState, review?: "doing" | "waiting"): PlanProgress["lines"] {
  const lines: PlanProgress["lines"] = [];
  const { search, events } = plan;
  if (search) {
    lines.push("error" in search ? { state: "failed", text: "Busca: não terminou" }
      : { state: "done", text: search.created || search.existing ? `Busca: ${many(search.created, "criado", "criados")}, ${search.existing} já ${search.existing === 1 ? "existia" : "existiam"}` : "Busca: nenhum evento novo" });
  }
  if (!plan.review || !events.length) return lines;
  const done = inState(plan, "done").length, left = inState(plan, "waiting", "running").length, missed = inState(plan, "failed", "gone").length;
  lines.push({ state: review ?? (done === events.length ? "done" : "failed"), text: `Análise: ${done} de ${events.length}` });
  if (missed) lines.push({ state: "failed", text: many(missed, "evento não analisado", "eventos não analisados") });
  if (left) lines.push({ state: "waiting", text: `Falta: ${many(left, "evento", "eventos")}` });
  return lines;
}

/** Between two steps: the browser asks for the next one. */
export const runningProgress = (plan: PlanState): PlanProgress => ({ running: true, lines: linesOf(plan, "doing") });

const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
export const CONTINUE = "Quer que eu continue?";

function searchSummary(city: string, search: Exclude<PlanSearch, { error: string }>): string {
  const { created, existing, leftOut } = search;
  const known = created ? ` (${existing} já ${existing === 1 ? "existia" : "existiam"})` : ` (${existing} já ${existing === 1 ? "estava importado" : "estavam importados"})`;
  return [
    created ? `busquei em ${city} e criei ${many(created, "evento pendente", "eventos pendentes")}${existing ? known : ""}.` : `busquei em ${city}. Não encontrei eventos novos${existing ? known : ""}.`,
    ...(leftOut ? [`${many(leftOut, "ficou", "ficaram")} de fora por dados incompletos ou por parecer repetido.`] : []),
    ...(search.partial ? ["O tempo da busca acabou antes do fim."] : []),
    ...(search.sourceDown ? ["Nem todas as fontes responderam."] : []),
  ].join(" ");
}

function reviewSummary(plan: PlanState): string {
  const done = inState(plan, "done"), total = plan.events.length;
  if (!done.length) return total === 1 ? "Não consegui analisar o evento." : `Não consegui analisar nenhum dos ${total} eventos.`;
  const counts = results.map(result => ({ result, total: done.filter(event => event.result === result).length })).filter(item => item.total);
  return `Analisei ${done.length} de ${total}: ${counts.map(item => `${item.total} ${RESULTS[item.result]}`).join(", ")}.`;
}

/** The plan ended, whole or not. `city` only matters when there was a search. */
export function endedProgress(plan: PlanState, city = ""): PlanProgress {
  const { search, events } = plan;
  const lines = linesOf(plan);
  if (search && "error" in search) return { running: false, lines, summary: { missing: search.error }, offer: { label: "Tentar de novo", step: "again" } };

  const reviewing = plan.review && events.length > 0;
  const left = leftovers(plan), gone = inState(plan, "gone"), done = inState(plan, "done").length;
  const partial = Boolean(search?.partial);
  const doneText = [...(search ? [searchSummary(city, search)] : []), ...(reviewing ? [reviewSummary(plan)] : [])].join(" ");
  const missing = [
    ...(left.length ? [`${many(left.length, "evento ficou", "eventos ficaram")} sem análise: ${named(left)}.`] : []),
    ...(gone.length ? [`${many(gone.length, "já saiu", "já saíram")} da fila: ${named(gone)}.`] : []),
    ...(plan.stopped ? [plan.stopped] : []),
    ...(events.length ? ["Nada foi publicado."] : []),
  ].join(" ");
  const queue = events.length - gone.length;
  const again = left.length > 0 || partial;
  const needed = [
    ...(queue ? [queue === 1 ? "decidir o evento na fila." : `decidir os ${queue} na fila.`] : []),
    ...(again ? [CONTINUE] : []),
  ].join(" ");
  return {
    running: false, lines,
    summary: {
      ...(doneText ? { done: capital(doneText) } : {}), ...(missing ? { missing } : {}),
      ...(needed ? { needed: capital(needed) } : {}), ...(queue ? { href: "/EventsCreated" } : {}),
    },
    ...(again ? { offer: { label: left.length && !done ? "Tentar a análise de novo" : "Continuar", step: "again" as const } } : {}),
  };
}

export const reviewedOf = (plan: PlanState): string => `${inState(plan, "done").length} de ${plan.events.length}`;

/** The page closed in the middle and the admin came back. */
export function pausedProgress(plan: PlanState, maybeRunning: boolean): PlanProgress {
  const at = reviewedOf(plan);
  return {
    running: false, lines: linesOf(plan, "waiting"),
    summary: { missing: maybeRunning ? `A análise estava em ${at}. Se ela não está rodando em outra aba, quer continuar?` : `A análise parou em ${at}. Quer continuar?` },
    offer: { label: "Continuar", step: "next" },
  };
}
