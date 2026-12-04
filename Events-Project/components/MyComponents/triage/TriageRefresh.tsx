"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type TriageRefreshProps = {
  /** While the event is under review, also refresh when the tab regains focus. */
  watch?: boolean;
  label?: string;
};

const MIN_INTERVAL_MS = 3000;

/** Reloads the server-rendered timeline. */
export function TriageRefresh({ watch = false, label = "Atualizar" }: TriageRefreshProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const lastRefresh = useRef(0);

  useEffect(() => {
    if (!watch) return;
    // Focus and visibility usually fire together: one refresh is enough.
    const onReturn = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRefresh.current < MIN_INTERVAL_MS) return;
      lastRefresh.current = Date.now();
      startTransition(() => router.refresh());
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [watch, router]);

  const refresh = () => {
    if (pending) return;
    lastRefresh.current = Date.now();
    startTransition(() => router.refresh());
  };

  return <Button type="button" variant="outline" aria-disabled={pending} onClick={refresh} className="aria-disabled:opacity-60"><RefreshCw className={pending ? "animate-spin motion-reduce:animate-none" : undefined} aria-hidden="true" />{pending ? "Atualizando…" : label}</Button>;
}
