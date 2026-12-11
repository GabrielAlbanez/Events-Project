"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ChatAvatar, ChatCover } from "../ChatAvatar";
import styles from "./Chat.module.css";

export type ChatStatusTone = "live" | "wait" | "off";
/**
 * Frosted header of an open conversation. `backLink` is the phone-only round back button to a list page.
 * The status line only appears when there is something to say (typing, partner presence, a connection problem or restricted access);
 * the retry action lives in the chat's own failure notice, not here.
 * `cover` (event chat) shows the event artwork in a rounded square; `image` (private chat) shows a person in a circle.
 */
export function ChatHeader({ name, image, cover, status, tone = "off", typing, back, backLink, action, badge }: { name: string; image?: string | null; cover?: string | null; status?: string; tone?: ChatStatusTone; typing: boolean; back?: () => void; backLink?: { href: string; label: string }; action?: ReactNode; badge?: ReactNode }) {
  const line = typing ? "digitando…" : status;
  return <header className={styles.header}>{back && <button type="button" className={`${styles.iconButton} ${styles.mobileBack}`} aria-label="Voltar à lista de conversas" onClick={back}><ArrowLeft size={20} aria-hidden="true" /></button>}{!back && backLink && <Link href={backLink.href} className={`${styles.iconButton} ${styles.mobileBack}`} aria-label={`Voltar para ${backLink.label}`}><ArrowLeft size={20} aria-hidden="true" /></Link>}{cover ? <ChatCover name={name} src={cover} /> : <ChatAvatar preview name={name} image={image} className="size-10 text-sm" />}<div className={styles.headerIdentity}><h1>{name}</h1><p role="status">{line && <><span aria-hidden="true" className={styles.statusDot} data-tone={typing ? "typing" : tone} /><span>{line}</span></>}</p>{badge && <div className={styles.headerBadge}>{badge}</div>}</div>{action && <div className={styles.headerActions}>{action}</div>}</header>;
}
