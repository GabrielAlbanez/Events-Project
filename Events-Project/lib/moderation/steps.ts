import type { TriageApplied, TriageRecord, TriageRecordItem, TriageSkipReason, TriageStepStatus } from "../../types/triage";
import type { Finding } from "./rules";
import type { AiVerdict } from "./gemini";

/** Turns one triage run into the steps stored with it. Pure. */
type RuleStepId = "data" | "cover" | "safety";
const RULE_STEPS: Record<string, RuleStepId> = {
  "past-date": "data", "no-location": "data", "short-description": "data",
  "image-unreadable": "cover", "small-image": "cover", "stretched-image": "cover", "duplicate-image": "cover",
  "high-price": "safety", "off-platform-payment": "safety", "adult-content": "safety",
};
export function stepOfRule(code: string): RuleStepId {
  return Object.prototype.hasOwnProperty.call(RULE_STEPS, code) ? RULE_STEPS[code] : "safety";
}

export interface TriageRunFacts {
  findings: Finding[];
  trust: "NEW" | "TESTING" | "TRUSTED";
  ai: AiVerdict | null;
  /** Used only when the AI did not run or did not answer. */
  aiSkipped: TriageSkipReason;
  aiSeriousMessage: (verdict: AiVerdict) => string;
  applied: TriageApplied;
}

function ruleStep(id: RuleStepId, findings: Finding[]): TriageRecordItem {
  const mine = findings.filter(finding => stepOfRule(finding.code) === id);
  const status: TriageStepStatus = mine.some(finding => finding.severity === "serious") ? "review" : mine.length ? "fix" : "pass";
  return { id, status, messages: mine.map(finding => finding.message) };
}

function trustStep({ trust, ai }: TriageRunFacts): TriageRecordItem {
  if (trust === "TRUSTED") return { id: "trust", status: "pass", messages: ["Organizador com eventos já aprovados."] };
  if (trust === "NEW") return { id: "trust", status: "review", messages: ["Organizador ainda sem eventos aprovados: a equipe confere antes de publicar."] };
  return ai
    ? { id: "trust", status: "pass", messages: ["Organizador em período de teste: depende também da avaliação da IA."] }
    : { id: "trust", status: "review", messages: ["Organizador em período de teste e sem avaliação da IA: a equipe confere antes de publicar."] };
}

function aiStep({ ai, aiSkipped, aiSeriousMessage }: TriageRunFacts): TriageRecordItem {
  if (!ai) return { id: "ai", status: "skipped", messages: [], reason: aiSkipped };
  const messages = ai.reason ? [ai.reason] : [];
  if (ai.serious) return { id: "ai", status: "review", messages: Array.from(new Set([aiSeriousMessage(ai), ...messages])) };
  return { id: "ai", status: !ai.matches || ai.category === "low_quality" ? "fix" : "pass", messages };
}

export function triageRecord(facts: TriageRunFacts): TriageRecord {
  return { v: 1, applied: facts.applied, items: [ruleStep("data", facts.findings), ruleStep("cover", facts.findings), ruleStep("safety", facts.findings), trustStep(facts), aiStep(facts)] };
}
