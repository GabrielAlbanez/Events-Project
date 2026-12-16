import type { ReactElement, ReactNode } from "react";
import { ImageResponse } from "next/og";

/**
 * Shared share-preview template (1200x630 PNG) for listing pages: Réveillon, "Este fim de semana", city pages.
 * Same visual language as app/eventos/[id]/opengraph-image.tsx. Never throws: a failed render returns the fallback.
 */
export const LISTING_OG_SIZE = { width: 1200, height: 630 } as const;
export const LISTING_OG_CONTENT_TYPE = "image/png";
const CACHE_CONTROL = "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400";

export type ListingOgItem = { name: string; when: string | null };
export type ListingOgImageProps = {
  title: string;
  /** e.g. "3 festas · virada de 2027". Omit it when the number is unknown: no number is ever invented. */
  subtitle?: string | null;
  /** Up to 3 are drawn. */
  items?: ReadonlyArray<ListingOgItem>;
  /** Shown alone when the data could not be read (e.g. "Réveillon em Campinas · EventMap"). */
  fallback: string;
};

const BRAND_BLUE = "#2D52FF";
const BRAND_DEEP = "#1B36D4";
const BRAND_LIME = "#C6F432";
const INK = "#070B1F";
const MAX_ITEMS = 3;

function truncate(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const word = cut.lastIndexOf(" ");
  return (word > max * 0.6 ? cut.slice(0, word) : cut).replace(/[\s,;:–-]+$/, "") + "…";
}

function Logo({ px = 44 }: { px?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <svg width={px} height={px} viewBox="0 0 40 40" fill="none">
        <path d="M20 3C12.3 3 6 9.2 6 16.8 6 26.5 16 33.5 20 38Z" fill={BRAND_BLUE} />
        <path d="M20 3C27.7 3 34 9.2 34 16.8 34 26.5 24 33.5 20 38Z" fill={BRAND_DEEP} />
        <circle cx="20" cy="16.5" r="6" fill={BRAND_LIME} />
      </svg>
      <div style={{ display: "flex", fontSize: Math.round(px * 0.72), fontWeight: 650, letterSpacing: "-0.04em", color: "#FFFFFF" }}>
        Event<span style={{ color: BRAND_LIME }}>Map</span>
      </div>
    </div>
  );
}

// Satori ignores "inset" and comma-separated backgrounds: one gradient per layer, explicit sizes.
// One soft glow only: every translucent radial layer adds ~60 KB to the PNG and the budget is 300 KB.
function Background() {
  return (
    <div style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, display: "flex", backgroundImage: `linear-gradient(135deg, ${INK} 0%, #0E1A5C 55%, ${BRAND_DEEP} 100%)` }}>
      <div style={{ position: "absolute", top: -260, right: -180, display: "flex", width: 720, height: 720, borderRadius: 999, backgroundImage: "radial-gradient(circle, rgba(198,244,50,0.24) 0%, rgba(198,244,50,0) 65%)" }} />
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div style={{ position: "relative", display: "flex", width: "100%", height: "100%", background: INK, color: "#FFFFFF", fontFamily: "Noto Sans, sans-serif" }}>
      <Background />
      <div style={{ position: "relative", display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "48px 64px 52px" }}>{children}</div>
    </div>
  );
}

function ListingCard({ title, subtitle, items = [] }: ListingOgImageProps) {
  const shown = items.slice(0, MAX_ITEMS);
  return (
    <Frame>
      <Logo />
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", flexGrow: 1, gap: 26 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", fontSize: shown.length ? 72 : 84, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.03em" }}>{truncate(title, 40)}</div>
          {subtitle && <div style={{ display: "flex", fontSize: 34, fontWeight: 600, color: BRAND_LIME }}>{truncate(subtitle, 60)}</div>}
        </div>
        {shown.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {shown.map((item, index) => (
              <div key={index} style={{ display: "flex", alignItems: "center", gap: 18, padding: "14px 22px", borderRadius: 20, background: "rgba(7,11,31,0.55)", border: "2px solid rgba(255,255,255,0.18)" }}>
                <div style={{ display: "flex", width: 12, height: 12, flexShrink: 0, borderRadius: 999, background: BRAND_LIME }} />
                <div style={{ display: "flex", flexGrow: 1, fontSize: 28, fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap" }}>{truncate(item.name, 46)}</div>
                {item.when && <div style={{ display: "flex", flexShrink: 0, fontSize: 26, color: "rgba(255,255,255,0.82)" }}>{item.when}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </Frame>
  );
}

function FallbackCard({ fallback }: { fallback: string }) {
  return (
    <Frame>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flexGrow: 1, gap: 32 }}>
        <Logo px={88} />
        <div style={{ display: "flex", maxWidth: 1000, fontSize: 60, fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.03em" }}>{truncate(fallback, 60)}</div>
      </div>
    </Frame>
  );
}

// Uses the font bundled with next/og (Noto Sans, with Portuguese accents); the app's Geist is a variable font Satori cannot parse.
async function render(element: ReactElement): Promise<ArrayBuffer> {
  // Rendering is lazy: read the body here so a Satori failure can still fall back.
  return new ImageResponse(element, LISTING_OG_SIZE).arrayBuffer();
}

/** PNG response for an opengraph-image route. Pass `null` as data when the page data failed to load. */
export async function listingOgImageResponse(data: Omit<ListingOgImageProps, "fallback"> | null, fallback: string): Promise<Response> {
  let body: ArrayBuffer;
  try {
    body = await render(data ? <ListingCard {...data} fallback={fallback} /> : <FallbackCard fallback={fallback} />);
  } catch {
    body = await render(<FallbackCard fallback={fallback} />);
  }
  return new Response(body, { headers: { "Content-Type": LISTING_OG_CONTENT_TYPE, "Cache-Control": CACHE_CONTROL } });
}
