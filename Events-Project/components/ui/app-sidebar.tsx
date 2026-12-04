"use client";

import {
  Activity,
  BadgeDollarSign,
  BarChart3,
  Bell,
  Bookmark,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  Compass,
  FileText,
  Flag,
  Gauge,
  HeartHandshake,
  History,
  Map,
  MessagesSquare, MessageSquareWarning,
  Megaphone,
  Presentation,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  CirclePlay,
  Download,
  Ticket,
  Receipt,
  TrendingUp,
  UserCog,
  UserRound,
  UsersRound,
  Wallet,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import type { MouseEvent } from "react";
import Link from "next/link";
import { ProfileAvatar } from "@/components/MyComponents/ProfileAvatar";
import { BrandLogo } from "@/components/MyComponents/BrandLogo";

import {
  Sidebar,
  SidebarContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "./button";
import { LogoutButton } from "@/components/MyComponents/LogoutButton ";
import { ThemeSwitcher } from "../MyComponents/ThemeSwitcher";
import { useInstallApp } from "@/hooks/useInstallApp";

type Role = "ADMIN" | "PROMOTER" | "BASIC";
type NavItem = { label: string; href: string; icon: typeof Compass; roles?: Role[]; guest?: boolean };

const members: Role[] = ["ADMIN", "PROMOTER", "BASIC"];
const organizers: Role[] = ["ADMIN", "PROMOTER"];

// Um ícone por item: o usuário reconhece cada destino pelo símbolo.
const navigation: NavItem[] = [
  { label: "Descobrir", href: "/", icon: Compass },
  { label: "Agenda de eventos", href: "/EventsCreated", icon: CalendarDays },
  { label: "Mapa de eventos", href: "/#home-discovery", icon: Map },
  { label: "Como funciona", href: "/conheca", icon: CirclePlay },
  // The sales page is the owner's pitch: one tap away for every visitor, near the top of the menu.
  { label: "Para organizadores", href: "/para-organizadores", icon: Megaphone },
  { label: "Minha agenda", href: "/salvos", icon: Bookmark, roles: members },
  { label: "Meus ingressos", href: "/ingressos", icon: Ticket, roles: members },
  { label: "Central de atividades", href: "/atividade", icon: Activity, roles: members },
  { label: "Salas com amigos", href: "/salas", icon: UsersRound, roles: members },
  { label: "Conversas", href: "/conversas", icon: MessagesSquare, roles: members },
  { label: "Notificações", href: "/notificacoes", icon: Bell, roles: members },
  { label: "Perfil de conexões", href: "/perfil-conexoes", icon: HeartHandshake, roles: members },
  { label: "Meu perfil", href: "/Profile", icon: UserRound, roles: members },
  { label: "Criar evento", href: "/CriarEvento", icon: CalendarPlus, roles: organizers },
  { label: "Meus eventos", href: "/myEvents", icon: ClipboardList, roles: organizers },
  { label: "Pagamentos", href: "/myEvents/pagamentos", icon: Wallet, roles: organizers },
  { label: "Resultados", href: "/resultados", icon: BarChart3, roles: organizers },
  { label: "Usuários", href: "/admin", icon: UserCog, roles: ["ADMIN"] },
  { label: "Importar eventos", href: "/admin/eventos-ia", icon: Sparkles, roles: ["ADMIN"] },
  { label: "Uso da IA", href: "/admin/uso-ia", icon: Gauge, roles: ["ADMIN"] },
  { label: "Destaques pagos", href: "/admin/destaques", icon: BadgeDollarSign, roles: ["ADMIN"] },
  { label: "Crescimento", href: "/admin/crescimento", icon: TrendingUp, roles: ["ADMIN"] },
  { label: "Apresentação", href: "/apresentacao", icon: Presentation, roles: ["ADMIN"] },
  { label: "Ingressos vendidos", href: "/admin/ingressos", icon: Receipt, roles: ["ADMIN"] },
  { label: "Denúncias de eventos", href: "/admin/reports", icon: ShieldAlert, roles: ["ADMIN"] },
  { label: "Denúncias de conexões", href: "/admin/conexoes-denuncias", icon: Flag, roles: ["ADMIN"] },
  { label: "Conteúdo sinalizado", href: "/admin/sinalizacoes", icon: MessageSquareWarning, roles: ["ADMIN"] },
  { label: "Auditoria de acesso", href: "/admin/auditoria", icon: History, roles: ["ADMIN"] },
  { label: "Privacidade e preferências", href: "/privacidade", icon: ShieldCheck },
  { label: "Seus dados e direitos", href: "/privacidade/solicitacoes", icon: FileText },
];

export function AppSidebar() {
  const pathname = usePathname();
  const { setOpen, setOpenMobile } = useSidebar();
  const closeNavigation = () => { setOpen(false); setOpenMobile(false); };
  const openNavigation = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    closeNavigation();
    if (href !== "/#home-discovery" || pathname !== "/" || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const url = new URL(window.location.href);
    url.hash = "home-discovery";
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    window.dispatchEvent(new CustomEvent("eventmap:discovery", { detail: { focusSearch: false } }));
  };
  const { installable, startInstall } = useInstallApp();
  // Close the menu first; the native prompt keeps the click's user activation for a few seconds.
  const openInstall = () => { closeNavigation(); window.setTimeout(() => void startInstall(), 120); };
  const { data: session, status } = useSession();
  const authenticatedUser = status === "authenticated" && session?.user?.id ? session.user : null;
  const role = authenticatedUser?.role;
  const visibleItems = navigation.filter((item) => {
    if (!item.roles) return true;
    if (!authenticatedUser) return Boolean(item.guest) && status === "unauthenticated";
    return typeof role === "string" && (item.roles as string[]).includes(role);
  });
  const groups = [
    { label: "Descobrir", paths: ["/", "/EventsCreated", "/#home-discovery", "/conheca", "/para-organizadores"] },
    { label: "Participar", paths: ["/salvos", "/ingressos", "/atividade", "/salas", "/conversas", "/notificacoes", "/perfil-conexoes", "/Profile"] },
    { label: "Organizar", paths: ["/CriarEvento", "/myEvents", "/myEvents/pagamentos", "/resultados"] },
    { label: "Administrar", paths: ["/admin", "/admin/eventos-ia", "/admin/uso-ia", "/admin/destaques", "/admin/crescimento", "/apresentacao", "/admin/ingressos", "/admin/reports", "/admin/conexoes-denuncias", "/admin/sinalizacoes", "/admin/auditoria"] },
    { label: "Privacidade", paths: ["/privacidade", "/privacidade/solicitacoes"] },
  ];
  const avatar = authenticatedUser?.image || null;

  return (
    <Sidebar className="h-screen w-[292px] overflow-hidden border-r border-sidebar-border bg-sidebar shadow-surface">
      <div className="shrink-0 px-4 pb-3 pt-3 md:px-5 md:pb-4 md:pt-6">
        <Link href="/" onClick={closeNavigation} className="group flex items-center gap-3 rounded-2xl p-1 transition hover:opacity-80">
          <div className="min-w-0">
            <BrandLogo />
            <p className="mt-2 text-xs text-muted-foreground">Descubra. Encontre. Viva.</p>
          </div>
        </Link>
      </div>

      <SidebarContent className="overscroll-contain px-3 py-3 md:py-5">
        {groups.map(group => {
          const items = visibleItems.filter(item => group.paths.includes(item.href));
          if (!items.length) return null;
          return <section key={group.label} className="mb-3 shrink-0 md:mb-5" aria-label={group.label}><p className="mb-2 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{group.label}</p>
        <SidebarMenu className="gap-1 md:gap-1.5">
          {items.map(({ label, href, icon: Icon }) => {
            const active = href === "/" || href === "/admin" || href === "/privacidade" ? pathname === href : href === "/myEvents" ? pathname.startsWith(href) && !pathname.startsWith("/myEvents/pagamentos") : pathname.startsWith(href);
            return (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton asChild isActive={active} className="relative h-11 shrink-0 rounded-xl px-3 font-medium text-sidebar-foreground transition-colors duration-200 hover:bg-cta/15 hover:text-sidebar-foreground data-[active=true]:bg-cta data-[active=true]:text-cta-foreground data-[active=true]:font-semibold data-[active=true]:hover:bg-cta data-[active=true]:hover:text-cta-foreground">
                  <Link href={href} onClick={event => openNavigation(event, href)}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu></section>; })}
        {installable && <section className="mb-3 shrink-0 md:mb-5" aria-label="App"><p className="mb-2 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">App</p>
          <SidebarMenu><SidebarMenuItem>
            <SidebarMenuButton onClick={openInstall} className="relative h-11 shrink-0 rounded-xl px-3 font-medium text-sidebar-foreground transition-colors duration-200 hover:bg-cta/15 hover:text-sidebar-foreground">
              <Download className="h-5 w-5" aria-hidden="true" />
              <span>Instalar app</span>
            </SidebarMenuButton>
          </SidebarMenuItem></SidebarMenu></section>}
      </SidebarContent>

      {(role === "ADMIN" || role === "PROMOTER") && (
        <div className="hidden shrink-0 px-4 pb-3 md:block">
          <Button asChild variant="cta" className="h-11 w-full rounded-xl">
            <Link href="/CriarEvento" onClick={closeNavigation}><Plus className="h-4 w-4" aria-hidden="true" /> Novo evento</Link>
          </Button>
        </div>
      )}

      <div className="shrink-0 border-t border-sidebar-border bg-sidebar-accent/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:p-4">
        <div className="mb-2 flex items-center justify-between gap-2 md:mb-3">
          <span className="text-sm font-medium text-sidebar-foreground">Aparência</span>
          <ThemeSwitcher />
        </div>
        {authenticatedUser ? (
          <>
            <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-2 shadow-surface md:rounded-2xl md:p-3">
              <ProfileAvatar preview size={40} src={avatar} name={authenticatedUser.name} className="h-10 w-10 rounded-xl object-cover ring-2 ring-border" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{authenticatedUser.name || "Usuário"}</p>
                <p className="truncate text-xs text-muted-foreground">{authenticatedUser.email}</p>
              </div>
            </div>
            <LogoutButton />
          </>
        ) : status === "loading" ? (
          <p role="status" className="text-sm text-muted-foreground">Carregando conta...</p>
        ) : (
          <div className="space-y-2 md:space-y-3">
            <p className="hidden text-sm leading-6 text-muted-foreground md:block">Entre para publicar eventos e salvar suas descobertas.</p>
            <Button asChild className="h-11 w-full rounded-xl bg-primary text-primary-foreground hover:bg-primary/90">
              <a href="/login" onClick={closeNavigation}>Entrar na plataforma</a>
            </Button>
          </div>
        )}
      </div>
    </Sidebar>
  );
}
