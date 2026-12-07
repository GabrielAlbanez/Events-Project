import Link from "next/link";
import { InstallAppFooterLink } from "./InstallAppCard";
import { cityPath } from "@/lib/cityPageContent";

/** Institutional links shared by the public pages. Hook-free (the install entry is its own client island), so it renders in server or client trees. */
export const siteFooterLinks = [
  { href: "/conheca", label: "Como funciona" },
  { href: "/para-organizadores", label: "Para organizadores" },
  { href: "/termos", label: "Termos de Uso" },
  { href: "/privacidade", label: "Privacidade" },
] as const;

/** Cities with a public page, read on the server (root layout) so the links are in the HTML for search engines. */
export type FooterCity = { name: string; slug: string };
export const FOOTER_CITY_LIMIT = 8;

const footerLink = "inline-flex min-h-11 items-center rounded-full text-sm font-medium text-muted-foreground transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";

export function SiteFooter({ className = "", cities = [] }: { className?: string; cities?: ReadonlyArray<FooterCity> }) {
  const shown = cities.slice(0, FOOTER_CITY_LIMIT);
  return (
    <footer className={`border-t border-border px-4 py-8 sm:px-6 lg:px-10 ${className}`}>
      {shown.length > 0 && (
        <nav aria-label="Eventos por cidade" className="mx-auto mb-4 max-w-6xl border-b border-border pb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Eventos por cidade</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {shown.map(city => (
              <li key={city.slug}><Link href={cityPath(city.slug)} className={footerLink}>{city.name}</Link></li>
            ))}
            <li><Link href="/cidades" className={`${footerLink} font-semibold text-brand`}>Ver todas</Link></li>
          </ul>
        </nav>
      )}
      <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2.5 text-sm text-muted-foreground"><span aria-hidden="true" className="h-[3px] w-[18px] shrink-0 rounded-full bg-cta" />EventMap — descubra e organize eventos perto de você.</p>
        <nav aria-label="Links institucionais">
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {siteFooterLinks.map(link => (
              <li key={link.href}>
                <Link href={link.href} className={footerLink}>{link.label}</Link>
              </li>
            ))}
            <InstallAppFooterLink />
          </ul>
        </nav>
      </div>
    </footer>
  );
}

export default SiteFooter;
