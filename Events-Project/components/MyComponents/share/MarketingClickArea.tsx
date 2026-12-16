"use client";

import type { ReactNode } from "react";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import type { MarketingMetricKey } from "@/lib/growth/marketing";

/**
 * Counts a click on the link inside (only with metrics consent; the API throttles repeats). The children stay server
 * rendered; the click bubbles up here, and the request uses keepalive, so the navigation does not cancel it.
 */
export function MarketingClickArea({ metricKey, className, children }: { metricKey: MarketingMetricKey; className?: string; children: ReactNode }) {
  return <div className={className} onClick={() => trackMarketing(metricKey)}>{children}</div>;
}
