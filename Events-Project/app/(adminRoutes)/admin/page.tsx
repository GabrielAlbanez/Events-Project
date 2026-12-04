"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { UsersRound } from "lucide-react";
import { FilterBar } from "@/components/MyComponents/FilterBar";
import { UserTable } from "@/components/MyComponents/UserTable";
import { Button } from "@/components/ui/button";
import { useSocket, useSocketStatus } from "@/context/SocketContext";
import { User as UserType } from "@/types";
import { FadeInView } from "@/components/animations/FadeInView";
import { ParallaxCard } from "@/components/animations/ParallaxCard";
import { TransferEventOwnership } from "@/components/MyComponents/organizer/TransferEventOwnership";

interface UserWithStatus extends UserType { online?: boolean }

export default function AdminPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const socket = useSocket();
  const socketConnected = useSocketStatus();
  const [users, setUsers] = useState<UserWithStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterValue, setFilterValue] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
  const [counts, setCounts] = useState({ total: 0, admins: 0, promoters: 0 });
  const request = useRef<AbortController | null>(null);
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


  if (status === "loading" || status !== "authenticated" || session?.user?.role !== "ADMIN") {
    return <div className="flex flex-1 items-center justify-center p-6"><p role="status" className="text-muted-foreground">Preparando painel de usuários...</p></div>;
  }

  return (
    <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <div className="mx-auto max-w-7xl">
        <header className="relative isolate mb-8 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-6 lg:grid-cols-[auto_minmax(0,1fr)_auto]"><FadeInView className="min-w-0 flex-1"><p className="mb-2 text-sm font-semibold uppercase tracking-widest text-brand">Administração</p><h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight sm:text-4xl"><UsersRound className="h-8 w-8 text-brand" aria-hidden="true" /> Usuários</h1><p className="mt-2 text-muted-foreground">Encontre contas, consulte eventos e gerencie permissões.</p></FadeInView><Link href="/admin/reports" className="col-start-2 inline-flex min-h-11 max-w-full items-center justify-self-start rounded-full border border-primary/30 bg-primary/5 px-4 text-sm font-semibold text-brand hover:bg-primary/10 lg:col-start-3 lg:row-start-1">Analisar denúncias →</Link><ParallaxCard className="pointer-events-none absolute -top-6 right-1/4 -z-10 hidden h-28 w-28 lg:block" pointerHost="parent" decorationClassName="absolute inset-0 rounded-full border border-primary/20 bg-primary/5 blur-[1px]" secondaryDecoration={<span />} secondaryClassName="absolute inset-5 rounded-full border border-primary/25 bg-primary/10"><span /></ParallaxCard></header>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border bg-card p-4 shadow-[var(--em-shadow-card)]"><p className="text-sm text-muted-foreground">Busque eventos reais e revise cada proposta antes de publicar.</p><Button asChild variant="outline"><Link href="/admin/eventos-ia">Importar eventos →</Link></Button></div>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border bg-card p-4 shadow-[var(--em-shadow-card)]"><p className="text-sm text-muted-foreground">Confira pagamentos Pix e ative os destaques pagos dos organizadores.</p><Button asChild variant="outline"><Link href="/admin/destaques">Destaques pagos →</Link></Button></div>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border bg-card p-4 shadow-[var(--em-shadow-card)]"><p className="text-sm text-muted-foreground">Acompanhe o funil de vendas para organizadores e aprove depoimentos.</p><Button asChild variant="outline"><Link href="/admin/crescimento">Crescimento →</Link></Button></div>

        <div className="mb-6 grid gap-3 sm:grid-cols-3" aria-label="Resumo de usuários">
          <FadeInView delay={0.04} stationary><SummaryCard label="Usuários cadastrados" value={counts.total} /></FadeInView>
          <FadeInView delay={0.08} stationary><SummaryCard label="Administradores" value={counts.admins} /></FadeInView>
          <FadeInView delay={0.12} stationary><SummaryCard label="Promotores" value={counts.promoters} /></FadeInView>
        </div>

        <section className="rounded-[22px] border border-border bg-card p-4 sm:p-6 shadow-[var(--em-shadow-card)]" aria-label="Lista de usuários">
          {!socketConnected && <p role="status" className="mb-4 rounded-xl border border-amber-300/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">Conexão em tempo real indisponível. A lista pode estar desatualizada.</p>}
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><h2 className="text-xl font-semibold">Lista de usuários</h2><p className="mt-1 text-sm text-muted-foreground">{loading ? "Carregando usuários..." : `${pagination.total} usuários encontrados · Página ${pagination.page} de ${pagination.totalPages}`}</p></div><Button type="button" variant="outline" disabled={loading} onClick={() => void fetchUsers()}>Atualizar lista</Button></div>
          <FilterBar filterValue={filterValue} onFilterChange={setFilterValue} statusValue={roleFilter} onStatusChange={value => { setRoleFilter(value); setPage(1); }} />
          {loading ? <div role="status" className="rounded-xl border border-dashed border-border px-4 py-12 text-center text-sm text-muted-foreground">Carregando usuários...</div> : error ? <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-8 text-center"><p className="text-sm text-foreground">{error}</p><Button type="button" className="mt-4" onClick={() => void fetchUsers()}>Tentar novamente</Button></div> : <UserTable key={session.user.id} users={users} setUsers={setUsers} />}
          {!loading && !error && <nav aria-label="Páginas de usuários" className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Até {pagination.pageSize} contas por página</p><div className="flex items-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Anterior</Button><span className="text-sm">{pagination.page} / {pagination.totalPages}</span><Button variant="outline" disabled={page >= pagination.totalPages} onClick={() => setPage(current => current + 1)}>Próxima</Button></div></nav>}
        </section>

        <div className="mt-6"><TransferEventOwnership /></div>
      </div>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return <div className="rounded-[22px] border border-border bg-card p-5 shadow-[var(--em-shadow-card)]"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-3xl font-semibold tracking-tight text-brand">{value}</p></div>;
}
