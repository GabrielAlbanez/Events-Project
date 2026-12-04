"use client";

import { hasMetricConsent } from "@/lib/metricConsent";
import type { MarketingMetricKey } from "@/lib/growth/marketing";

/** Counts a sales-page moment only when the visitor allowed optional metrics. Never throws. */
export function trackMarketing(key: MarketingMetricKey): void {
  if (!hasMetricConsent()) return;
  try {
    void fetch("/api/marketing-metric", {
      method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }),
    }).catch(() => undefined);
  } catch { /* metrics never break the page */ }
}
