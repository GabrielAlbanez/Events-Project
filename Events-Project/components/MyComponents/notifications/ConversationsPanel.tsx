"use client";

import Link from "next/link";
import { AlertCircle, Heart, WifiOff } from "lucide-react";
import type { PartyInboxResource } from "@/hooks/usePartyInbox";
import { conversationHref, formatActivity, inboxPreview } from "@/utils/partyInbox";
import { ChatAvatar } from "../ChatAvatar";

/** Compact conversation list for the notification center. Data comes from usePartyInbox (owned by the caller). */
export function ConversationsPanel({ inbox, onNavigate }: { inbox: PartyInboxResource; onNavigate: () => void }) {
  return (
    <div aria-busy={inbox.loading} className="space-y-3">
      {!inbox.online && (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-amber-500/10 px-3 py-2.5 text-sm text-foreground">
          <WifiOff className="size-4 shrink-0" aria-hidden="true" />Sem conexão. Mostrando a última lista carregada.
        </p>
      )}
      {inbox.error && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-destructive/30 px-3 py-2 text-sm">
          <AlertCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span className="min-w-0 flex-1">{inbox.error}</span>
          <button type="button" disabled={inbox.refreshing || !inbox.online} onClick={() => void inbox.refresh()} className="min-h-11 font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50">Tentar novamente</button>
        </div>
      )}
      {inbox.loading ? (
        <div role="status" className="overflow-hidden rounded-[20px] bg-primary/[0.05] ring-1 ring-primary/10 dark:bg-primary/[0.1] dark:ring-primary/15">
          <span className="sr-only">Carregando conversas…</span>
          {[0, 1, 2].map(index => (
            <div key={index} aria-hidden="true" className="flex items-center gap-3 px-3 py-3">
              <span className="size-11 shrink-0 rounded-full bg-muted motion-safe:animate-pulse" />
              <span className="grid flex-1 gap-2"><span className="h-3.5 w-2/5 rounded bg-muted motion-safe:animate-pulse" /><span className="h-3 w-4/5 rounded bg-muted motion-safe:animate-pulse" /></span>
            </div>
          ))}
        </div>
      ) : inbox.items.length === 0 ? (
        !inbox.error && (
          <div className="mx-auto grid max-w-xs justify-items-center gap-2 px-5 py-10 text-center">
            <span className="mb-1 grid size-12 place-items-center rounded-2xl bg-primary/10 text-brand"><Heart className="size-5" aria-hidden="true" /></span>
            <p className="text-base font-semibold">Você ainda não tem conversas</p>
            <p className="text-sm leading-6 text-muted-foreground">Quando o interesse for mútuo em um evento, a conversa aparece aqui.</p>
          </div>
        )
      ) : (
        <ul aria-label="Conversas recentes" className="divide-y divide-primary/10 overflow-hidden rounded-[20px] bg-primary/[0.05] ring-1 ring-primary/10 dark:bg-primary/[0.1] dark:ring-primary/15">
          {inbox.items.map(item => {
            const unread = item.unreadCount ?? 0;
            const activity = item.lastMessage?.createdAt ?? item.createdAt;
            return (
              <li key={item.id}>
                <Link href={conversationHref(item.id)} onClick={onNavigate} className="flex min-h-[68px] items-center gap-3 px-3 py-2.5 transition-colors hover:bg-primary/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none">
                  <ChatAvatar name={item.profile.displayName} image={item.profile.photoUrl || null} className="size-11 text-sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className={`min-w-0 flex-1 truncate text-sm ${unread ? "font-bold" : "font-semibold"}`}>{item.profile.displayName}</span>
                      {activity && <time dateTime={activity} className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatActivity(activity)}</time>}
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span className={`min-w-0 flex-1 truncate text-sm ${unread ? "text-foreground" : "text-muted-foreground"}`}>{inboxPreview(item)}</span>
                      {unread > 0 && <span className="min-w-[20px] shrink-0 rounded-full bg-primary px-1.5 text-center text-[11px] font-bold leading-5 tabular-nums text-primary-foreground" aria-label={`${unread} ${unread === 1 ? "mensagem não lida" : "mensagens não lidas"}`}>{unread > 99 ? "99+" : unread}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
