"use client";

import { memo, useRef } from "react";
import { m, useReducedMotion } from "framer-motion";
import { AlertCircle, Check, CheckCheck, Clock3 } from "lucide-react";
import type { EventChatMessage } from "@/types/eventChat";
import { ChatAvatar, ChatMessageImage } from "../ChatAvatar";
import styles from "./Chat.module.css";

export function chatDate(value: string) {
  const date = new Date(value), today = new Date(), yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Hoje";
  if (date.toDateString() === yesterday.toDateString()) return "Ontem";
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric" }).format(date);
}
const linkPattern = /(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]])/g;
/** Plain text with http(s) addresses made clickable; React escapes everything else. */
function MessageText({ text }: { text: string }) {
  return <p className={styles.messageText}>{text.split(linkPattern).map((part, index) => index % 2 === 1 ? <a key={index} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a> : part)}</p>;
}
const RISE_EASE = [0.32, 0.72, 0, 1] as const;
/**
 * `first`/`last` mark the edges of a consecutive group (corners tighten on the sender side, the last one carries the tail).
 * The sender photo sits on the last bubble of the group; the others keep a spacer of the same size. Own photo: event chat only.
 * `enter` is true only for messages that arrive after the history was shown: they rise and fade in (transform/opacity, 250ms).
 */
export const MessageBubble = memo(function MessageBubble({ message, first, last = true, enter = false, date, privateMode, deliveredThrough, readThrough, failed, retry, onImageLoad, windowKey }: { message: EventChatMessage; first: boolean; last?: boolean; enter?: boolean; date?: string; privateMode: boolean; deliveredThrough: number; readThrough: number; failed: boolean; retry: () => void; onImageLoad: () => void; windowKey?: string }) {
  const reduced = useReducedMotion();
  // Decided once at mount, so a re-render right after arrival never cuts the motion short.
  const entering = useRef(enter).current;
  const state = message.id < 0 ? failed ? "Falha no envio" : "Aguardando confirmação" : readThrough >= message.id && privateMode ? "Lida" : deliveredThrough >= message.id && privateMode ? "Entregue" : "Enviada";
  const showsPhoto = !privateMode || !message.own;
  const showsAuthor = !privateMode && !message.own && first;
  // A local (optimistic) bubble is visible at once; CSS only lifts it into place, never fades it.
  const rise = entering && !reduced && message.id > 0;
  return <m.li data-window-key={windowKey} data-message-id={message.id > 0 ? message.id : undefined} initial={rise ? { opacity: 0, y: 8 } : { opacity: 1, y: 0 }} animate={{ opacity: 1, y: 0 }} transition={rise ? { duration: .25, ease: RISE_EASE } : { duration: 0 }} className={styles.messageRow}>{date && <div className={styles.date}><span>{date}</span></div>}{showsAuthor && <p className={styles.author}><span className={styles.authorName}>{message.author.name}</span>{message.author.role && <span className={styles.roleBadge}>{message.author.role === "organizer" ? "Organizador" : "Equipe"}</span>}</p>}<div className={`${styles.messageLine} ${message.own ? styles.ownLine : ""} ${first && !showsAuthor ? styles.sequenceStart : ""}`}>{showsPhoto && <span className={last ? styles.authorAvatar : styles.avatarSpacer}>{last && <ChatAvatar preview={!message.own} name={message.author.name} image={message.author.image} className="size-8 text-xs" />}</span>}<article className={`${styles.bubble} ${message.own ? styles.ownBubble : styles.incomingBubble} ${first ? styles.groupFirst : ""} ${last ? styles.groupLast : ""} ${message.id < 0 && entering && !reduced ? styles.localEnter : ""}`}>{message.image && <ChatMessageImage url={message.image.url} onLoad={onImageLoad} />}{message.text && <MessageText text={message.text} />}<div className={styles.metadata}><time dateTime={message.createdAt}>{new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(message.createdAt))}</time>{message.own && <span aria-label={state} title={state} className={state === "Lida" ? styles.read : ""}>{message.id < 0 ? failed ? <button type="button" aria-label="Reenviar mensagem" className={styles.retry} onClick={retry}><AlertCircle size={14} /></button> : <Clock3 size={13} aria-hidden="true" /> : state === "Lida" || state === "Entregue" ? <CheckCheck size={16} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}<span className="sr-only">{state}</span></span>}</div></article></div></m.li>;
});
