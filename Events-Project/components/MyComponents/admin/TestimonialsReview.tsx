"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { ProfileAvatar } from "@/components/MyComponents/ProfileAvatar";
import { Button } from "@/components/ui/button";
import type { AdminTestimonial, TestimonialStatusValue } from "@/lib/services/testimonials";
import { cn } from "@/lib/utils";

type Filter = TestimonialStatusValue | "ALL";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "PENDING", label: "Pendentes" }, { value: "APPROVED", label: "Publicados" }, { value: "REJECTED", label: "Recusados" }, { value: "ALL", label: "Todos" },
];
const STATUS_LABEL: Record<TestimonialStatusValue, { label: string; className: string }> = {
  PENDING: { label: "Pendente", className: "bg-amber-500/12 text-amber-800 dark:text-amber-200" },
  APPROVED: { label: "Publicado", className: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-200" },
  REJECTED: { label: "Recusado", className: "bg-destructive/10 text-destructive" },
};
const loadError = "Não foi possível carregar os depoimentos. Confira suas permissões e tente novamente.";
const dateTime = (value: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(value));

async function message(response: Response, fallback: string) {
  const body: unknown = await response.json().catch(() => null);
  return body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : fallback;
}

/** Admin review of organizer testimonials: only approved ones reach the sales page. */
export function TestimonialsReview() {
  const [filter, setFilter] = useState<Filter>("PENDING");
  const [items, setItems] = useState<AdminTestimonial[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const request = useRef(0);

  const load = useCallback(async (value: Filter) => {
    const id = ++request.current;
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/admin/testimonials${value === "ALL" ? "" : `?status=${value}`}`, { credentials: "same-origin", cache: "no-store" });
      if (id !== request.current) return;
      if (!response.ok) { setError(await message(response, loadError)); return; }
      const body = (await response.json()) as { items: AdminTestimonial[] };
      if (id === request.current) setItems(body.items);
    } catch {
      if (id === request.current) setError(loadError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(filter); }, [filter, load]);

  const review = async (item: AdminTestimonial, status: TestimonialStatusValue) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const response = await fetch("/api/admin/testimonials", {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, status }),
      });
      if (!response.ok) { toast.error(await message(response, response.status === 404 ? "Este depoimento não existe mais." : "Não foi possível salvar a decisão."), { toastId: `testimonial:${item.id}` }); return; }
      toast.success(status === "APPROVED" ? "Depoimento publicado." : status === "REJECTED" ? "Depoimento recusado." : "Depoimento voltou para pendentes.", { role: "status" });
      await load(filter);
    } catch {
      toast.error("Não foi possível salvar a decisão. Tente novamente.", { toastId: `testimonial:${item.id}` });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="testimonials-title" aria-busy={loading} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="testimonials-title" className="text-xl font-semibold">Depoimentos de organizadores</h2>
          <p className="mt-1 text-sm text-muted-foreground">Só os aprovados aparecem na página para organizadores. O organizador pode retirar a autorização a qualquer momento.</p>
        </div>
        <div role="group" aria-label="Filtrar depoimentos" className="flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => setFilter(item.value)} className={cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none", filter === item.value ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground")}>{item.label}</button>
          ))}
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div role="status" className="space-y-3"><span className="sr-only">Carregando depoimentos...</span>{[0, 1].map((index) => <div key={index} aria-hidden="true" className="h-32 animate-pulse rounded-[22px] border bg-card motion-reduce:animate-none" />)}</div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-center gap-4 rounded-[22px] border bg-card p-8 text-center shadow-[var(--em-shadow-card)]">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive"><AlertCircle className="size-6" aria-hidden="true" /></span>
          <p className="max-w-md text-sm leading-6">{error}</p>
          <Button type="button" className="min-h-11" onClick={() => void load(filter)}>Tentar novamente</Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-[22px] border border-dashed bg-card p-8 text-center">
          <Inbox className="size-8 text-brand" aria-hidden="true" />
          <p className="font-semibold">Nenhum depoimento aqui</p>
          <p className="text-sm text-muted-foreground">Organizadores com evento publicado podem enviar o depoimento em Meus eventos.</p>
        </div>
      ) : (
        <ul className={cn("space-y-3", loading && "opacity-60")}>
          {items.map((item) => {
            const status = STATUS_LABEL[item.status];
            const busy = busyId === item.id;
            return (
              <li key={item.id} className="rounded-[22px] border bg-card p-5 shadow-[var(--em-shadow-card)]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <ProfileAvatar src={item.image} name={item.name} size={40} decorative className="size-10 rounded-full object-cover" fallbackClassName="bg-primary/10 text-sm font-semibold text-brand" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{item.name}</p>
                      <p className="truncate text-sm text-muted-foreground">{item.eventName || "Sem evento informado"} · {dateTime(item.updatedAt)}</p>
                    </div>
                  </div>
                  <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", status.className)}>{status.label}</span>
                </div>
                <blockquote className="mt-4 whitespace-pre-wrap break-words rounded-2xl bg-muted/40 p-4 text-[15px] leading-7">“{item.quote}”</blockquote>
                <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  {item.status !== "PENDING" && <Button type="button" variant="outline" className="min-h-11" disabled={Boolean(busyId)} onClick={() => void review(item, "PENDING")}>Voltar para pendentes</Button>}
                  {item.status !== "REJECTED" && <Button type="button" variant="outline" className="min-h-11" disabled={Boolean(busyId)} onClick={() => void review(item, "REJECTED")}>Recusar</Button>}
                  {item.status !== "APPROVED" && <Button type="button" variant="cta" className="min-h-11" disabled={Boolean(busyId)} onClick={() => void review(item, "APPROVED")}>{busy ? <><Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Salvando...</> : "Aprovar e publicar"}</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
