"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Search, UserRound } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { BrandLogo } from "./BrandLogo";
import { ProfileAvatar } from "./ProfileAvatar";
import NotificationBell from "./NotificationBell";
import ConversationsLink from "./ConversationsLink";
import styles from "./SiteHeader.module.css";

export function SiteHeader() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const { setOpen, setOpenMobile } = useSidebar();
  const [mapActive, setMapActive] = useState(false);
  const authenticated = status === "authenticated" && Boolean(session?.user?.id);
  // Quem ainda não publica eventos (visitante ou conta BASIC) vê o atalho comercial.
  const showOrganizers = status === "unauthenticated" || (authenticated && session?.user?.role === "BASIC");
  const firstName = session?.user?.name?.trim().split(/\s+/)[0] || "Minha conta";

  useEffect(() => {
    const sync = () => setMapActive(pathname === "/" && ["#home-discovery", "#home-discovery-search"].includes(window.location.hash));
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); };
  }, [pathname]);

  const closeMenu = () => { setOpen(false); setOpenMobile(false); };
  const isPlainClick = (event: MouseEvent<HTMLAnchorElement>) => !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0;
  const openHome = (event: MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== "/" || !isPlainClick(event)) return;
    event.preventDefault();
    closeMenu();
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    setMapActive(false);
    window.dispatchEvent(new Event("eventmap:home"));
  };
  const openDiscovery = (event: MouseEvent<HTMLAnchorElement>, focusSearch = false) => {
    if (pathname !== "/" || !isPlainClick(event)) return;
    event.preventDefault();
    closeMenu();
    const url = new URL(window.location.href);
    url.hash = focusSearch ? "home-discovery-search" : "home-discovery";
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setMapActive(true);
    window.dispatchEvent(new CustomEvent("eventmap:discovery", { detail: { focusSearch } }));
  };

  return <header className={styles.header} data-site-navigation>
    <div className={styles.inner}>
      <div className={styles.brandGroup}>
        <SidebarTrigger className={styles.menu} aria-label="Abrir menu de navegação" title="Abrir menu de navegação" />
        <Link href="/" className={styles.brand} onClick={openHome} aria-label="EventMap — início"><BrandLogo priority /></Link>
      </div>
      <nav className={styles.navigation} aria-label="Navegação principal">
        <Link href="/" onClick={openHome} aria-current={pathname === "/" && !mapActive ? "page" : undefined}>Descobrir</Link>
        <Link href="/EventsCreated" aria-current={pathname === "/EventsCreated" ? "page" : undefined}>Agenda</Link>
        <Link href="/#home-discovery" onClick={event => openDiscovery(event)} aria-current={pathname === "/" && mapActive ? "location" : undefined}>Mapa</Link>
        <Link href="/conheca" aria-current={pathname === "/conheca" ? "page" : undefined}>Como funciona</Link>
      </nav>
      <div className={styles.actions}>
        {showOrganizers && <Link href="/para-organizadores" className={styles.organizers} aria-current={pathname === "/para-organizadores" ? "page" : undefined}>Para organizadores</Link>}
        <Link href="/#home-discovery-search" onClick={event => openDiscovery(event, true)} className={styles.search} aria-label="Buscar eventos no mapa" title="Buscar eventos"><Search size={20} aria-hidden="true" /></Link>
        {authenticated && <ConversationsLink />}
        {authenticated && <NotificationBell />}
        {status === "loading" ? <span className={styles.accountLoading} role="status" aria-label="Carregando conta" /> : authenticated ? <Link href="/Profile" className={styles.account} aria-label="Minha conta" aria-current={pathname === "/Profile" ? "page" : undefined}><ProfileAvatar src={session?.user?.image} name={session?.user?.name} size={28} decorative className={styles.avatar} fallbackClassName={styles.avatarFallback} /><span className={styles.accountName}>{firstName}</span></Link> : <>
          <a href="/login" onClick={closeMenu} className={styles.login} aria-label="Entrar na plataforma"><UserRound size={18} aria-hidden="true" /><span>Entrar</span></a>
          <a href="/register" onClick={closeMenu} className={styles.signup}>Criar conta</a>
        </>}
      </div>
    </div>
  </header>;
}
