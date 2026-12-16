"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import type { MarketingMetricKey } from "@/lib/growth/marketing";
import { cn } from "@/lib/utils";

export type ShareLinkButtonProps = {
  /** Absolute link, or a path resolved against the current origin (build it with sharePageUrl from lib/shareText). */
  url: string;
  /** Message sent with the link. It must only carry real numbers. */
  text: string;
  /** Share sheet title; defaults to the text. */
  title?: string;
  /** Marketing counter recorded on tap (only with metrics consent, like every marketing counter). */
  metricKey?: MarketingMetricKey;
  label?: string;
  className?: string;
};

type Status = "idle" | "copied" | "manual";
const COPIED_MS = 4000;

/** Phones get the system share sheet; desktops (even when they support Web Share) get a copied link. */
function prefersShareSheet(): boolean {
  return typeof navigator.share === "function" && window.matchMedia?.("(pointer: coarse)").matches === true;
}

/**
 * Generic "Compartilhar" for public listing pages: Web Share on phones, otherwise copies "text + link" and says
 * "Link copiado"; when copying is blocked, shows the link in a selectable field.
 */
export function ShareLinkButton({ url, text, title, metricKey, label = "Compartilhar", className }: ShareLinkButtonProps) {
  const [status, setStatus] = useState<Status>("idle");
  const [link, setLink] = useState(url);
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fieldId = useId();

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => { if (status === "manual") field.current?.select(); }, [status]);

  async function share() {
    const href = new URL(url, window.location.origin).href;
    setLink(href);
    if (metricKey) trackMarketing(metricKey);
    if (prefersShareSheet()) {
      try {
        await navigator.share({ title: title ?? text, text, url: href });
        return;
      } catch (error) {
        // Closing the sheet is not an error; any other failure falls through to copying.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${href}`);
      setStatus("copied");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setStatus(current => (current === "copied" ? "idle" : current)), COPIED_MS);
    } catch {
      setStatus("manual");
    }
  }

  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2", className)}>
      <Button type="button" variant="outline" onClick={() => void share()}>
        {status === "copied" ? <Check aria-hidden="true" /> : <Share2 aria-hidden="true" />}
        {label}
      </Button>
      <p role="status" aria-live="polite" className="text-sm font-semibold text-brand empty:hidden">{status === "copied" ? "Link copiado" : ""}</p>
      {status === "manual" && (
        <div className="w-full min-w-0 max-w-md space-y-1">
          <label htmlFor={fieldId} className="block text-sm text-muted-foreground">Copie o link:</label>
          <input
            ref={field}
            id={fieldId}
            readOnly
            value={link}
            onFocus={event => event.currentTarget.select()}
            className="h-11 w-full min-w-0 rounded-[14px] border bg-card px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          />
        </div>
      )}
    </div>
  );
}
