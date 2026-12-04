"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { ChatAvatar } from "../ChatAvatar";
import styles from "./Chat.module.css";

export type ChatStatusTone = "live" | "wait" | "off";
/** Frosted header of an open conversation. `backLink` is the phone-only round back button to a list page. */
export function ChatHeader({ name, image, status, tone = "off", typing, refresh, disabled, back, backLink, action, badge }: { name: string; image?: string | null; status: string; tone?: ChatStatusTone; typing: boolean; refresh: () => void; disabled: boolean; back?: () => void; backLink?: { href: string; label: string }; action?: ReactNode; badge?: ReactNode }) {
  return <header className={styles.header}>{back && <button type="button" className={`${styles.iconButton} ${styles.mobileBack}`} aria-label="Voltar à lista de conversas" onClick={back}><ArrowLeft size={20} aria-hidden="true" /></button>}{!back && backLink && <Link href={backLink.href} className={`${styles.iconButton} ${styles.mobileBack}`} aria-label={`Voltar para ${backLink.label}`}><ArrowLeft size={20} aria-hidden="true" /></Link>}<ChatAvatar preview name={name} image={image} className="size-10 text-sm" /><div className={styles.headerIdentity}><h1>{name}</h1><p role="status"><span aria-hidden="true" className={styles.statusDot} data-tone={typing ? "typing" : tone} /><span>{typing ? "digitando…" : status}</span></p>{badge && <div className={styles.headerBadge}>{badge}</div>}</div><div className={styles.headerActions}>{action}<button type="button" className={styles.iconButton} aria-label="Atualizar conversa" title="Atualizar conversa" onClick={refresh} disabled={disabled}><RefreshCw size={18} aria-hidden="true" /></button></div></header>;
}
