"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { RefreshCw, UsersRound } from "lucide-react";
import { FilterBar } from "@/components/MyComponents/FilterBar";
import { UserTable } from "@/components/MyComponents/UserTable";
import { Button } from "@/components/ui/button";
import { useSocket, useSocketStatus } from "@/context/SocketContext";
import { User as UserType } from "@/types";
import { FadeInView } from "@/components/animations/FadeInView";
import { AdminAttentionCard } from "@/components/MyComponents/admin/AdminAttentionCard";
import { AdminShortcutGrid } from "@/components/MyComponents/admin/AdminShortcutGrid";
import { AdminPageSkeleton, UsersEmpty, UsersError, UsersSkeleton } from "@/components/MyComponents/admin/AdminUsersStates";
import { TransferEventOwnership } from "@/components/MyComponents/organizer/TransferEventOwnership";
import { cn } from "@/lib/utils";

interface UserWithStatus extends UserType { online?: boolean }

const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "America/Sao_Paulo" });

export default function AdminPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const socket = useSocket();
  const socketConnected = useSocketStatus();
  const [users, setUsers] = useState<UserWithStatus[]>([]);
  const [loading, setLoading] = useState(true);
  /** Stays true after the first answer: from then on a new request dims the list instead of replacing it. */
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterValue, setFilterValue] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
  const [counts, setCounts] = useState({ total: 0, admins: 0, promoters: 0 });
  const request = useRef<AbortController | null>(null);
  const list = useRef<HTMLElement>(null);
  const identity = useRef(session?.user?.id);
  identity.current = status === "authenticated" && session?.user?.role === "ADMIN" ? session.user.id : undefined;
  useEffect(() => { const timer = setTimeout(() => { setQuery(filterValue.trim()); setPage(1); }, 300); return () => clearTimeout(timer); }, [filterValue]);
  // Organizer request notifications link to /admin?q=<email>; prefill the search once.
  useEffect(() => { const initial = new URLSearchParams(window.location.search).get("q")?.trim().slice(0, 100); if (initial) setFilterValue(initial); }, []);

  const fetchUsers = useCallback(async () => {
    if (!identity.current) return;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    const account = identity.current;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/dataAllUser?${new URLSearchParams({ page: String(page), q: query, role: roleFilter })}`, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error();
      const result: { status: string; data?: UserType[]; pagination: typeof pagination; counts: typeof counts } = await response.json();
      if (controller.signal.aborted || account !== identity.current) return;
      setPagination(result.pagination); setCounts(result.counts);
      if (result.status !== "success" || !Array.isArray(result.data)) throw new Error("Invalid response");
      const loadedUsers = result.data;
      setUsers((previous) => loadedUsers.map((user) => ({
        ...user,
        online: previous.find((item) => item.id === user.id)?.online ?? false,
      })));
      setLoaded(true);
      // Presence may have arrived before this page of accounts finished loading.
      if (socket.connected) socket.emit("request-active-users");
    } catch {
      if (controller.signal.aborted || account !== identity.current) return;
      setError("Não foi possível carregar os usuários. Tente novamente.");
    } finally {
      if (!controller.signal.aborted && account === identity.current) setLoading(false);
    }
  }, [page, query, roleFilter, socket]);

  useEffect(() => {
    if (status === "loading") return;
    if (session?.user?.role !== "ADMIN") {
      request.current?.abort(); setUsers([]);
      router.replace("/login");
      return;
    }
    void fetchUsers();
    return () => request.current?.abort();
  }, [fetchUsers, router, session?.user?.id, session?.user?.role, status]);

  useEffect(() => {
    if (!session?.user?.id) return;
    const handleUpdateUsers = () => void fetchUsers();
    const handleActiveUsers = (activeUserIds: string[]) => {
      setUsers((previous) => previous.map((user) => ({ ...user, online: activeUserIds.includes(user.id) })));
    };
    const handleConnect = () => {
      void fetchUsers();
      socket.emit("request-active-users");
    };
    const handleDisconnect = () => setUsers((previous) => previous.map((user) => ({ ...user, online: false })));
    socket.on("update-users", handleUpdateUsers);
    socket.on("active-users", handleActiveUsers);
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    if (socket.connected) socket.emit("request-active-users");
    return () => {
      socket.off("update-users", handleUpdateUsers);
      socket.off("active-users", handleActiveUsers);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
    };
  }, [socket, session?.user?.id, fetchUsers]);

  const clearFilters = () => {
    setFilterValue(""); setQuery(""); setRoleFilter("all"); setPage(1);
    list.current?.focus({ preventScroll: true });
  };
  const goToPage = (next: number) => {
    setPage(next);
    list.current?.scrollIntoView({ block: "start" });
  };

  if (status === "loading" || status !== "authenticated" || session?.user?.role !== "ADMIN") return <Shell><AdminPageSkeleton /></Shell>;

  const firstName = session.user.name?.trim().split(/\s+/)[0];
  const today = new Date();
  const total = (value: number) => loaded ? value : error ? "—" : null;

  return (
    <Shell>
      <FadeInView {...entrance}>
        <header>
          <p className="text-sm font-semibold uppercase leading-5 tracking-widest text-brand">Administração</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Painel do admin</h1>
          <p className="mt-2 text-muted-foreground">{firstName && `Olá, ${firstName} · `}<span className="sm:hidden">{shortDate.format(today).replace(" de ", " ").replace(".", "")}</span><span className="hidden sm:inline">{longDate.format(today)}</span></p>
        </header>
      </FadeInView>
      <FadeInView {...entrance} delay={0.04}><AdminAttentionCard /></FadeInView>
      <FadeInView {...entrance} delay={0.08}><AdminShortcutGrid /></FadeInView>
      <FadeInView {...entrance} delay={0.12}>
        <ul className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Resumo de usuários">
          <SummaryCard label="Usuários" fullLabel="Usuários cadastrados" value={total(counts.total)} />
          <SummaryCard label="Admins" fullLabel="Administradores" value={total(counts.admins)} />
          <SummaryCard label="Promotores" fullLabel="Promotores" value={total(counts.promoters)} />
        </ul>
      </FadeInView>

      <FadeInView {...entrance} delay={0.12}>
        <section ref={list} tabIndex={-1} className="scroll-mt-[calc(var(--site-header-height,76px)+16px)] rounded-[var(--em-radius-card)] border border-border bg-card p-4 shadow-[var(--em-shadow-card)] outline-none sm:p-6" aria-label="Lista de usuários">
          {!socketConnected && <p role="status" className="mb-3 flex items-center gap-2 text-xs text-muted-foreground"><span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />Conexão em tempo real indisponível. A lista pode estar desatualizada.</p>}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--em-radius-tile)] bg-primary/10 text-brand"><UsersRound className="h-5 w-5" aria-hidden="true" /></span>
              <div className="min-w-0">
                <h2 className="text-xl font-semibold">Usuários</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">Encontre contas, consulte eventos e gerencie permissões.</p>
                <p role="status" className="mt-1 min-h-10 text-sm font-medium tabular-nums text-foreground sm:min-h-5">{loaded ? `${pagination.total} usuários encontrados · Página ${pagination.page} de ${pagination.totalPages}` : loading && <span className="sr-only">Carregando usuários...</span>}</p>
              </div>
            </div>
            <Button type="button" variant="outline" className="shrink-0 self-start" disabled={loading} onClick={() => void fetchUsers()}><RefreshCw className={cn("h-4 w-4", loading && "motion-safe:animate-spin")} aria-hidden="true" />Atualizar lista</Button>
          </div>
          <FilterBar filterValue={filterValue} onFilterChange={setFilterValue} statusValue={roleFilter} onStatusChange={value => { setRoleFilter(value); setPage(1); }} />
          {error ? <UsersError message={error} onRetry={() => void fetchUsers()} /> : !loaded ? <UsersSkeleton rows={pagination.pageSize} /> : <>
            <div aria-busy={loading} className={cn("transition-opacity duration-150 motion-reduce:transition-none", loading && "opacity-60")}>
              {users.length ? <UserTable key={session.user.id} users={users} setUsers={setUsers} /> : <UsersEmpty filtered={Boolean(query) || roleFilter !== "all"} onClear={clearFilters} />}
            </div>
            {(users.length > 0 || page > 1) && <nav aria-label="Páginas de usuários" className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Até {pagination.pageSize} contas por página</p><div className="flex items-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => goToPage(page - 1)}>Anterior</Button><span className="text-sm tabular-nums">{pagination.page} / {pagination.totalPages}</span><Button variant="outline" disabled={page >= pagination.totalPages} onClick={() => goToPage(page + 1)}>Próxima</Button></div></nav>}
          </>}
        </section>
      </FadeInView>

      <TransferEventOwnership />
    </Shell>
  );
}

const entrance = { duration: 0.22, distance: 8 };

/** The room on the right (computer) and at the bottom (phone) belongs to Mira's button, which never covers a control of this page. */
function Shell({ children }: { children: ReactNode }) {
  return <div className="min-h-[inherit] min-w-0 flex-1 bg-muted/40 px-4 pb-[calc(var(--mobile-nav-space,0px)+88px)] pt-6 dark:bg-background sm:px-6 lg:pl-10 lg:pr-24 lg:pt-10 2xl:pl-24">
    <div className="mx-auto max-w-7xl space-y-6 lg:space-y-8">{children}</div>
  </div>;
}

/** `value` null: still loading. The bar has the height of the number, so the card does not change size. */
function SummaryCard({ label, fullLabel, value }: { label: string; fullLabel: string; value: number | string | null }) {
  return <li className="min-w-0 rounded-[var(--em-radius-card)] border border-border bg-card p-3 shadow-[var(--em-shadow-card)] sm:p-5">
    <p className="text-xs text-muted-foreground sm:text-sm"><span aria-hidden="true">{label}</span><span className="sr-only">{fullLabel}</span></p>
    <p className="mt-1 flex h-9 items-center text-3xl font-bold tabular-nums tracking-tight text-brand">{value ?? <span aria-hidden="true" className="h-7 w-10 rounded-lg bg-muted motion-safe:animate-pulse" />}</p>
  </li>;
}
