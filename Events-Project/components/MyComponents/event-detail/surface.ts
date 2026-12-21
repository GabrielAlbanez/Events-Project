/** Inner cards of the event page: slightly lighter than the page background, no colored border. */
export const detailCard = "min-w-0 rounded-[20px] bg-muted/70 p-4 dark:bg-card sm:p-5";
/** Neutral pill action inside those cards (44px). */
export const detailPill = "em-motion-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-wait disabled:opacity-60";
/** Text link of the page: ink underlined, blue stays out of the calls to action. */
export const detailLink = "font-semibold text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground";
/** Main call to action of the page: lime, the only filled button color here. */
export const detailCta = "em-motion-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-cta px-5 py-2 text-sm font-bold text-cta-foreground hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-wait disabled:opacity-60";
/** Around CheckInPass, which other screens share: only here its button and code link leave the blue. */
export const detailPass = "[&_button[aria-expanded]]:rounded-full [&_button[aria-expanded]]:border-border [&_button[aria-expanded]]:bg-background [&_button[aria-expanded]]:text-foreground [&_button[aria-expanded]:hover]:bg-muted [&_summary]:text-foreground";
