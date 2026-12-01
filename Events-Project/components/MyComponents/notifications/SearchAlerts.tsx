"use client";

import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";

type Alert = { id: string; label: string };
const isAlert = (value: unknown): value is Alert => Boolean(value) && typeof (value as Alert).id === "string" && typeof (value as Alert).label === "string";

/** "Seus avisos": standing searches created on the home. Hidden while there is none. */
export function SearchAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/search-alerts", { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then((data: { alerts?: unknown } | null) => { if (!controller.signal.aborted && Array.isArray(data?.alerts)) setAlerts(data.alerts.filter(isAlert)); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  if (!alerts.length) return null;
  const remove = async (alert: Alert) => {
    setBusy(alert.id); setError("");
    try {
      const response = await fetch(`/api/search-alerts?id=${encodeURIComponent(alert.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error();
      setAlerts(current => current.filter(item => item.id !== alert.id));
    } catch { setError("Não foi possível apagar o aviso. Tente novamente."); }
    setBusy("");
  };
  return <section aria-labelledby="search-alerts-title" className="mb-6 rounded-[22px] border bg-card p-4 sm:p-5">
    <h2 id="search-alerts-title" className="flex items-center gap-2 text-base font-semibold"><BellRing aria-hidden="true" className="h-4 w-4 text-brand" />Seus avisos</h2>
    <p className="mt-1 text-sm text-muted-foreground">Você recebe uma notificação quando um evento assim for publicado.</p>
    <ul className="mt-3 flex flex-wrap gap-2">{alerts.map(alert => <li key={alert.id} className="inline-flex max-w-full items-center rounded-full border bg-background pl-4 text-sm font-medium"><span className="min-w-0 truncate">{alert.label}</span><button type="button" disabled={busy === alert.id} aria-label={`Apagar aviso ${alert.label}`} onClick={() => void remove(alert)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"><X aria-hidden="true" className="h-4 w-4" /></button></li>)}</ul>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
  </section>;
}
