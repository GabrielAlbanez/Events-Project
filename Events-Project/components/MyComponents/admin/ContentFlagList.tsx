"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Loader2, MessageSquare, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export type ContentFlagItem = { id: string; kind: string; excerpt: string; reasons: string[]; createdAt: string; eventId: string | null; eventName: string | null; userName: string };

export function ContentFlagList({ initial }: { initial: ContentFlagItem[] }) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const decide = async (id: string, status: "DISMISSED" | "HANDLED") => {
    if (busy) return;
    setBusy(id); setError("");
    try {
      const response = await fetch("/api/admin/content-flags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
      if (!response.ok) throw new Error();
      setItems(current => current.filter(item => item.id !== id));
    } catch { setError("Não foi possível salvar a decisão. Tente novamente."); }
    setBusy("");
  };
  return <div className="space-y-3">
    {error && <p role="alert" className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
    <p role="status" className="text-sm text-muted-foreground">{items.length === 0 ? "Tudo revisado." : `${items.length} ${items.length === 1 ? "item" : "itens"} para revisar.`}</p>
    <ul className="space-y-3">{items.map(item => {
      const Icon = item.kind === "CHAT" ? MessageSquare : UserRound;
      return <li key={item.id} className="rounded-[22px] border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Icon aria-hidden="true" className="h-4 w-4 text-brand" /><span>{item.kind === "CHAT" ? "Chat de evento" : "Perfil de conexões"}</span><span aria-hidden="true">·</span><span className="break-words font-medium text-foreground">{item.userName}</span><span aria-hidden="true">·</span><time dateTime={item.createdAt}>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(item.createdAt))}</time></div>
        <blockquote className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-3 text-sm">{item.excerpt}</blockquote>
        <ul aria-label="Motivos" className="mt-3 flex flex-wrap gap-2">{item.reasons.map(reason => <li key={reason} className="rounded-full bg-destructive/10 px-3 py-1 text-xs font-semibold text-destructive">{reason}</li>)}</ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={busy !== ""} onClick={() => void decide(item.id, "DISMISSED")}>{busy === item.id ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <X aria-hidden="true" className="h-4 w-4" />}Não é problema</Button>
          <Button type="button" variant="outline" disabled={busy !== ""} onClick={() => void decide(item.id, "HANDLED")}><Check aria-hidden="true" className="h-4 w-4" />Já tratei</Button>
          {item.eventId && <Button asChild variant="ghost"><Link href={`/eventos/${encodeURIComponent(item.eventId)}`}>{item.eventName ?? "Abrir evento"}</Link></Button>}
          <Button asChild variant="ghost"><Link href="/admin">Usuários</Link></Button>
        </div>
      </li>;
    })}</ul>
  </div>;
}
