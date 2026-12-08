"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CopyPlus, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { duplicarEvento } from "@/app/(actions)/eventos/actions";
import { trackMarketing } from "@/lib/growth/trackMarketing";

/** Counts one report view (only with the metrics cookie, like every marketing counter). */
export function PostEventReportViewTracker() {
  useEffect(() => { trackMarketing("post_event_report_view"); }, []);
  return null;
}

/** "Publicar a próxima edição" reuses the existing duplicate flow: a draft copy with blank dates, opened for editing. */
export function PostEventReportActions({ eventId, canDuplicate }: { eventId: string; canDuplicate: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  const publishNext = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    trackMarketing("post_event_report_next_edition_click");
    try {
      const result = await duplicarEvento(eventId);
      if (!result.success || !("evento" in result) || !result.evento) {
        toast.error(result.message);
        return;
      }
      toast.success("Cópia criada como rascunho. Defina as novas datas.");
      router.push(`/eventos/${encodeURIComponent(result.evento.id)}/editar`);
    } catch {
      toast.error("Não foi possível criar a próxima edição. Tente novamente.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      {canDuplicate && (
        <button type="button" onClick={() => void publishNext()} disabled={busy} aria-busy={busy}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-cta px-5 text-sm font-semibold text-cta-foreground hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" /> : <CopyPlus className="h-4 w-4" aria-hidden="true" />}
          Publicar a próxima edição
        </button>
      )}
      <Link href="/resultados?periodo=all"
        className="inline-flex min-h-11 items-center justify-center rounded-full border px-5 text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
        Ver todos os resultados
      </Link>
    </div>
  );
}
