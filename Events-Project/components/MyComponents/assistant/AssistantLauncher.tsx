"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { AssistantMark } from "./AssistantMark";
import { readConversation } from "./kept";
import styles from "./Assistant.module.css";

const loadPanel = () => import("./AssistantPanel");
/** Its own file, downloaded on the first tap: the admin pages carry only this button. */
const AssistantPanel = dynamic(loadPanel, { ssr: false });

/** Marks the history entry that the open panel adds, so that the back button closes it instead of leaving the page. */
const MARK = "assistantPanel";
const marked = (state: unknown) => typeof state === "object" && state !== null && MARK in state;

/** Fixed button that opens Mira. The server decides who gets it (AssistantSlot.tsx). */
export function AssistantLauncher() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  /** Stays true after the first tap: the conversation survives closing the panel and changing between admin pages. */
  const [loaded, setLoaded] = useState(() => readConversation().items.length > 0);
  const [loading, setLoading] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onPop = (event: PopStateEvent) => setOpen(isOpen => isOpen && marked(event.state));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const show = async () => {
    if (loading) return;
    setLoading(true);
    try { await loadPanel(); }
    catch { toast.error("Não consegui abrir a Mira. Confira a internet e tente de novo."); return; }
    finally { setLoading(false); }
    setLoaded(true);
    setOpen(true);
    // Next reloads the page, and the conversation goes, when an entry comes back without the state that Next wrote in it.
    if (!marked(window.history.state)) window.history.pushState({ ...window.history.state, [MARK]: true }, "");
  };

  const close = useCallback(() => {
    setOpen(false);
    if (marked(window.history.state)) window.history.back();
  }, []);

  /** Mira opens a page: the window, which covers it, closes and gives its place in the history. The conversation stays. */
  const go = useCallback((href: string) => {
    if (href === pathname) { close(); return; }
    setOpen(false);
    if (marked(window.history.state)) router.replace(href); else router.push(href);
  }, [close, pathname, router]);

  return <>
    <button ref={button} type="button" onClick={() => void show()} aria-label="Abrir a Mira, assistente da administração" aria-haspopup="dialog" aria-expanded={open} aria-busy={loading} data-assistant-launcher className={styles.launcher}>
      <AssistantMark className={styles.launcherMark} />
      <span className={styles.launcherName}>Mira</span>
    </button>
    {loaded && <AssistantPanel open={open} onClose={close} onNavigate={go} returnFocus={() => button.current?.focus()} />}
  </>;
}
