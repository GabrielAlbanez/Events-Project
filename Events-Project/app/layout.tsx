import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { cookies } from "next/headers";
import ClientProviders from "@/components/Providers/ClientProviders";
import { AppToaster } from "@/components/ui/AppToaster";
import "react-toastify/dist/ReactToastify.css";
import { RouteTransition } from "@/components/animations/RouteTransition";
import { homeIntroScript } from "@/lib/homeIntro";
import { listTopCities } from "@/lib/services/cityPages";
import { FOOTER_CITY_LIMIT } from "@/components/MyComponents/SiteFooter";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: {
    default: "EventMap — descubra experiências perto de você",
    template: "%s | EventMap",
  },
  description: "Encontre eventos, explore novos lugares e viva experiências que combinam com você.",
  applicationName: "EventMap",
  keywords: ["eventos", "agenda", "mapa", "experiências", "São Paulo"],
  // Home Screen install (iOS needs it for web push); the manifest lives in app/manifest.ts.
  appleWebApp: { capable: true, title: "EventMap", statusBarStyle: "default" },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar:state")?.value === "true";
  // Cached for an hour and bounded by a short timeout: without the database the footer just has no city links.
  const footerCities = (await listTopCities(FOOTER_CITY_LIMIT)).map(({ name, slug }) => ({ name, slug }));

  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Must run before the first paint: it decides whether the home entrance plays. */}
        <script dangerouslySetInnerHTML={{ __html: homeIntroScript }} />
      </head>
      <body>
        <ClientProviders defaultOpen={defaultOpen} footerCities={footerCities}>
          <AppToaster />
          <RouteTransition>{children}</RouteTransition>
        </ClientProviders>
      </body>
    </html>
  );
}
