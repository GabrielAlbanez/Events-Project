"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { trackMarketing } from "@/lib/growth/trackMarketing";

type SalesCtaLinkProps = { href: string; className?: string; children: ReactNode; "aria-label"?: string };

/** Main call to action of the sales pages: counts the click (only with metrics consent) and navigates. */
export function SalesCtaLink({ href, className, children, ...rest }: SalesCtaLinkProps) {
  return <Link href={href} className={className} aria-label={rest["aria-label"]} onClick={() => trackMarketing("organizer_cta_click")}>{children}</Link>;
}
