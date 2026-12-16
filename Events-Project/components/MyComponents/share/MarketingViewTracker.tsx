"use client";

import { useEffect } from "react";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import type { MarketingMetricKey } from "@/lib/growth/marketing";

/** Counts one page view for a marketing key (only with metrics consent; the API throttles repeats). Renders nothing. */
export function MarketingViewTracker({ metricKey }: { metricKey: MarketingMetricKey }) {
  useEffect(() => { trackMarketing(metricKey); }, [metricKey]);
  return null;
}
