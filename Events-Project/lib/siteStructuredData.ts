/**
 * Facts only: name, address, logo file that ships in public/ and the home search, which opens `/?q=` with the
 * results already filtered (HomeDiscoveryClient reads `q` on load). No ratings, counts or FAQ here.
 */
export const SITE_NAME = "EventMap";
export const SITE_LOGO_PATH = "/branding/app-icon-512.png";

type JsonLdNode = Record<string, unknown>;

export function homeStructuredData(origin: URL): { "@context": string; "@graph": JsonLdNode[] } {
  const home = new URL("/", origin).href;
  const organizationId = home + "#organization";
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": organizationId, name: SITE_NAME, url: home, logo: new URL(SITE_LOGO_PATH, origin).href },
      {
        "@type": "WebSite", "@id": home + "#website", name: SITE_NAME, url: home, inLanguage: "pt-BR",
        publisher: { "@id": organizationId },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: home + "?q={search_term_string}" },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}
