"use client";

import { useState } from "react";
import Link from "next/link";
import { BellPlus, BellRing, Loader2 } from "lucide-react";
import type { SearchIntent } from "@/types/ai";
import styles from "./EventMapAiSearch.module.css";

/** Turns the last search into a standing alert. Date and "perto de mim" are left out: an alert is for any day. */
export function SearchAlertButton({ intent }: { intent: SearchIntent }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "login">("idle");
  const [error, setError] = useState("");
  if (!intent.q && !intent.categoria && !intent.cidade) return null;
  const save = async () => {
    setState("saving"); setError("");
    try {
      const response = await fetch("/api/search-alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: intent.q, termos: intent.termos, categoria: intent.categoria, cidade: intent.cidade, gratis: intent.gratis, preco: intent.preco }) });
      if (response.status === 401) { setState("login"); return; }
      const data = await response.json().catch(() => null) as { ok?: unknown; error?: unknown } | null;
      if (response.ok && data?.ok === true) { setState("saved"); return; }
      setError(typeof data?.error === "string" ? data.error : "Não foi possível criar o aviso agora.");
    } catch { setError("Não foi possível criar o aviso agora."); }
    setState("idle");
  };
  if (state === "saved") return <p role="status" className={styles.alertNote}><BellRing size={16} aria-hidden="true" />Pronto! Avisamos quando aparecer um evento assim, em qualquer data. <Link href="/notificacoes">Ver meus avisos</Link></p>;
  if (state === "login") return <p role="status" className={styles.alertNote}><Link href="/login">Entre na sua conta</Link> para receber o aviso.</p>;
  return <div>
    <button type="button" className={styles.alertButton} disabled={state === "saving"} onClick={() => void save()}>{state === "saving" ? <Loader2 size={17} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <BellPlus size={17} aria-hidden="true" />}Avise-me quando aparecer</button>
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </div>;
}
