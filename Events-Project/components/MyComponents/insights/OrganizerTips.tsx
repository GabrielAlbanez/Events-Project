"use client";

import { useState } from "react";
import Link from "next/link";
import { Lightbulb, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AiResult, OrganizerTip } from "@/types/ai";

function isTips(value: unknown): value is AiResult<OrganizerTip[]> {
  if (!value || typeof value !== "object") return false;
  const result = value as { ok?: unknown; data?: unknown; error?: unknown };
  if (result.ok === false) return typeof result.error === "string";
  return result.ok === true && Array.isArray(result.data) && result.data.every(tip => tip && typeof tip.eventId === "string" && typeof tip.eventName === "string" && typeof tip.problem === "string" && typeof tip.action === "string");
}

/** Tips asked by the organizer, from the totals of the period on screen. */
export function OrganizerTips({ period }: { period: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tips, setTips] = useState<OrganizerTip[]>([]);
  const ask = async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/ai/organizer-tips", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ period }) });
      const data: unknown = await response.json().catch(() => null);
      if (!isTips(data)) setError("Não foi possível gerar dicas agora. Tente novamente.");
      else if (!data.ok) setError(data.error);
      else setTips(data.data);
    } catch { setError("Não foi possível gerar dicas agora. Tente novamente."); }
    setLoading(false);
  };
  return <section aria-labelledby="organizer-tips-title" className="rounded-[22px] border bg-card p-5 sm:p-6 shadow-[var(--em-shadow-card)]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><h2 id="organizer-tips-title" className="flex items-center gap-2 text-xl font-semibold"><Lightbulb aria-hidden="true" className="h-5 w-5 text-brand" />O que fazer agora</h2><p className="mt-1 text-sm text-muted-foreground">Dicas a partir dos seus totais. Nenhum dado de participantes é enviado.</p></div>
      <Button type="button" variant="cta" disabled={loading} onClick={() => void ask()}>{loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />}{loading ? "Lendo os números…" : tips.length ? "Gerar de novo" : "Ver dicas"}</Button>
    </div>
    <div aria-live="polite">
      {error && <p className="mt-4 text-sm text-muted-foreground">{error}</p>}
      {tips.length > 0 && <><ul className="mt-4 grid gap-3 md:grid-cols-2">{tips.map((tip, index) => <li key={index} className="min-w-0 rounded-xl border p-4"><Link href={`/eventos/${encodeURIComponent(tip.eventId)}`} className="block truncate text-sm font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{tip.eventName}</Link><p className="mt-2 break-words font-medium">{tip.action}</p><p className="mt-1 break-words text-sm text-muted-foreground">{tip.problem}</p></li>)}</ul><p className="mt-3 text-xs text-muted-foreground">Dicas geradas por IA. Confira antes de mudar o evento.</p></>}
    </div>
  </section>;
}
