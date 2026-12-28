"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type KeyboardEvent, type SetStateAction } from "react";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, LazyMotion, m, MotionConfig, useReducedMotion } from "framer-motion";
import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Button as HeroButton } from "@heroui/react";
import { AlertCircle, ArrowDownUp, Check, CheckCircle2, ChevronDown, Globe, Inbox, RefreshCw, Search, Sparkles, Trash2, WifiOff } from "lucide-react";
import { toast } from "react-toastify";
import { solicitarCorrecao } from "@/app/(actions)/eventos/actions";
import { deleteEvents } from "@/app/(actions)/deleteEvents/action";
import { validateEvents } from "@/app/(actions)/validateEvents/action";
import { loadLayoutFeatures } from "@/components/animations/config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { AI_REVIEW_URL, useAiReviewRun, type AiReviewDone } from "@/hooks/useAiReviewRun";
import { aiReviewTargets, countAiReviews, countByTab, currentAiReview, defaultSort, defaultTab, filterQueue, isPending, nextPendingId, queueProgress, queueSortLabels, queueSummary, queueTabs, reviewProblems, sortQueue, type QueueSort, type QueueTab } from "@/lib/adminReviewQueue";
import { cn } from "@/lib/utils";
import type { Evento } from "@/types";
import type { AiReviewResult } from "@/types/triage";
import { AiResultsStrip, AiRunHud, aiStepLabel, isRunning } from "./AdminAiReview";
import { AdminReviewDetail } from "./AdminReviewDetail";
import { AiBulkDialog, CorrectionDialog, DeleteDialog, type AiBulk } from "./AdminReviewDialogs";
import { CountUp, QueueClearedMark, QueueRow, QueueTabs, queuePanelId, queueTabLabelId, type RowScan } from "./AdminReviewQueue";
import { flyArtwork, reviewEase, successHoldMs, tabAccent } from "./adminReviewTheme";
import { useHideGlobalRealtimeNotice } from "@/context/SocketContext";

export type AdminReviewActions = {
  validate: (ids: string[], adminId: string) => Promise<{ status: string; message?: string; validatedEventIds?: string[] }>;
  requestCorrection: (id: string, reason: string) => Promise<{ success: boolean; message?: string }>;
  remove: (ids: string[], adminId: string) => Promise<{ status: string; message?: string }>;
};

const serverActions: AdminReviewActions = { validate: validateEvents, requestCorrection: solicitarCorrecao, remove: deleteEvents };

export type AdminReviewWorkspaceProps = {
  adminId: string;
  events: Evento[];
  onEventsChange: Dispatch<SetStateAction<Evento[]>>;
  isLoading: boolean;
  error: string;
  socketConnected: boolean;
  onRefresh: () => Promise<void>;
  /** Called after a confirmed mutation so other sessions and this list refresh. */
  onChanged: (payload?: { validatedEventIds?: string[] }) => void;
  actions?: AdminReviewActions;
};

type SuccessMoment = { ids: ReadonlySet<string>; order: Evento[]; tab: QueueTab; label: string; nextName: string | null };

/** Small batches keep each request and its notifications inside the server limits. */
const AI_BATCH = 5;
async function postAiBulk({ kind, ids }: AiBulk): Promise<string[]> {
  const response = await fetch(AI_REVIEW_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: kind, ids }) });
  const data = await response.json().catch(() => null) as { ids?: unknown; message?: unknown } | null;
  if (!response.ok || !Array.isArray(data?.ids)) throw new Error(typeof data?.message === "string" ? data.message : "Não foi possível concluir. Tente novamente.");
  return data.ids.filter((id): id is string => typeof id === "string");
}

const desktopQuery = "(min-width: 1024px)";
function subscribeDesktop(callback: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const useIsDesktop = () => useSyncExternalStore(subscribeDesktop, () => window.matchMedia(desktopQuery).matches, () => false);
const noExitIds: ReadonlySet<string> = new Set();

type LiveState = "live" | "connecting" | "offline";
/** Reconnecting is normal for a few seconds; only a lasting failure counts as offline (and shows the banner). */
const OFFLINE_AFTER_MS = 15000;
function useLiveState(connected: boolean): LiveState {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    setOffline(false);
    if (connected) return;
    const timer = window.setTimeout(() => setOffline(true), OFFLINE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [connected]);
  return connected ? "live" : offline ? "offline" : "connecting";
}

const emptyCopy: Record<QueueTab, { title: string; text: string }> = {
  pending: { title: "Fila zerada", text: "Nenhum evento aguarda sua decisão agora." },
  published: { title: "Nenhum evento publicado", text: "Eventos aprovados aparecem aqui." },
  changes: { title: "Nenhuma correção em aberto", text: "Eventos devolvidos ao promotor aparecem aqui." },
  cancelled: { title: "Nenhum evento cancelado", text: "Eventos cancelados pela organização aparecem aqui." },
  ended: { title: "Nenhum evento encerrado", text: "Eventos finalizados aparecem aqui." },
  all: { title: "Nenhum evento recebido", text: "Quando um promotor enviar um evento, ele aparece aqui." },
};

function QueueSkeleton() {
  return <div role="status" aria-live="polite" aria-busy="true" className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
    <span className="sr-only">Carregando eventos...</span>
    <div aria-hidden="true" className="divide-y divide-border rounded-[22px] border border-border bg-card shadow-[var(--em-shadow-card)]">{Array.from({ length: 6 }, (_, index) => <div key={index} className="flex items-center gap-3 py-2.5 pl-14 pr-3 sm:pl-16"><div className="h-14 w-14 shrink-0 animate-pulse rounded-xl bg-muted motion-reduce:animate-none sm:w-[84px]" /><div className="flex-1 space-y-2"><div className="h-3.5 w-3/5 rounded-full bg-muted" /><div className="h-3 w-2/5 rounded-full bg-muted" /></div></div>)}</div>
    <div aria-hidden="true" className="hidden h-96 rounded-[22px] border border-border bg-card lg:block shadow-[var(--em-shadow-card)]" />
  </div>;
}

export function AdminReviewWorkspace({ adminId, events, onEventsChange, isLoading, error, socketConnected, onRefresh, onChanged, actions = serverActions }: AdminReviewWorkspaceProps) {
  useHideGlobalRealtimeNotice();
  const isDesktop = useIsDesktop();
  const reducedMotion = Boolean(useReducedMotion());
  const liveState = useLiveState(socketConnected);
  const [now] = useState(() => new Date());
  const [chosenTab, setChosenTab] = useState<QueueTab | null>(null);
  const [chosenSort, setChosenSort] = useState<QueueSort | null>(null);
  const [query, setQuery] = useState("");
  const [importedOnly, setImportedOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [correctionEvent, setCorrectionEvent] = useState<Evento | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<Evento[]>([]);
  const [decidedCount, setDecidedCount] = useState(0);
  const [success, setSuccess] = useState<SuccessMoment | null>(null);
  const [confirmedExitIds, setConfirmedExitIds] = useState<ReadonlySet<string>>(noExitIds);
  const [layoutTick, setLayoutTick] = useState(0);
  const [settledTab, setSettledTab] = useState<QueueTab | null>(null);
  const [aiFilter, setAiFilter] = useState<AiReviewResult | null>(null);
  const [aiBulk, setAiBulk] = useState<AiBulk | null>(null);
  const [following, setFollowing] = useState(false);
  /** Events of the current/last AI run, and those the server already started checking (the rest wait their turn). */
  const [aiRunIds, setAiRunIds] = useState<ReadonlySet<string>>(noExitIds);
  const [aiSeenIds, setAiSeenIds] = useState<ReadonlySet<string>>(noExitIds);
  const lock = useRef(false);
  const queueRef = useRef<HTMLDivElement>(null);
  const focusTimer = useRef<number | undefined>(undefined);
  const holdTimer = useRef<number | undefined>(undefined);
  const releaseHold = useRef<((restoreFocus: boolean) => void) | null>(null);
  const skipFocusRestore = useRef(false);
  const flyFrom = useRef<string | null>(null);

  // Atalho "Validar agora" da importação. Lido no cliente para a página não precisar de Suspense no build.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("importados") === "pendentes") { setImportedOnly(true); setChosenTab("pending"); }
  }, []);
  useEffect(() => () => { window.clearTimeout(focusTimer.current); window.clearTimeout(holdTimer.current); }, []);

  const tab = chosenTab ?? defaultTab(events);
  const sort = chosenSort ?? defaultSort(tab);
  const counts = useMemo(() => countByTab(events, importedOnly), [events, importedOnly]);
  const summary = useMemo(() => queueSummary(events, now), [events, now]);
  const aiCounts = useMemo(() => countAiReviews(events), [events]);
  const activeAiFilter = tab === "pending" && aiFilter && aiCounts[aiFilter] > 0 ? aiFilter : null;
  const expiredIds = useMemo(() => events.filter(event => isPending(event) && reviewProblems(event, now).some(problem => problem.id === "past")).map(event => event.id), [events, now]);
  const liveQueue = useMemo(() => sortQueue(filterQueue(events, { tab, importedOnly, query }).filter(event => !activeAiFilter || currentAiReview(event) === activeAiFilter), sort, now), [events, tab, importedOnly, query, sort, activeAiFilter, now]);
  const onReviewed = useCallback((id: string, done: AiReviewDone) => {
    const triage = { verdict: done.result === "approved" ? "GREEN" as const : done.result === "risk" ? "RED" as const : "YELLOW" as const, trust: done.trust, reasons: done.reasons, aiUsed: done.aiUsed, createdAt: done.createdAt, aiReview: { result: done.result, stale: false } };
    onEventsChange(list => list.map(item => item.id === id ? { ...item, triage } : item));
  }, [onEventsChange]);
  const { run: aiRun, start: startAiRun, stop: stopAiRun } = useAiReviewRun(onReviewed);
  const aiRunning = isRunning(aiRun);
  const aiActiveId = aiRun.active.keys().next().value as string | undefined;
  useEffect(() => {
    if (!aiRun.active.size) return;
    setAiSeenIds(current => {
      const started = Array.from(aiRun.active.keys()).filter(id => !current.has(id));
      return started.length ? new Set([...Array.from(current), ...started]) : current;
    });
  }, [aiRun.active]);
  // During the success moment the list holds still; the decided row leaves only when it ends.
  const visible = success && success.tab === tab ? success.order : liveQueue;
  const explicit = selectedId ? visible.find(event => event.id === selectedId) ?? null : null;
  const detailEvent = explicit ?? (isDesktop ? visible[0] ?? null : null);
  const detailId = detailEvent?.id ?? null;
  const detailIndex = detailEvent ? visible.findIndex(event => event.id === detailEvent.id) : -1;
  const checkedVisible = useMemo(() => visible.filter(event => checkedIds.has(event.id)), [visible, checkedIds]);
  const checkedPending = checkedVisible.filter(isPending);
  const allChecked = visible.length > 0 && checkedVisible.length === visible.length;
  const hasFilters = Boolean(activeAiFilter) || importedOnly || Boolean(query.trim());
  const entrance = !reducedMotion && !isLoading && visible.length > 0 && settledTab !== tab;
  const selectAllRef = useCallback((node: HTMLInputElement | null) => { if (node) node.indeterminate = checkedVisible.length > 0 && !allChecked; }, [checkedVisible.length, allChecked]);

  // Rows read `entrance` only when they mount, so later socket refreshes never replay the stagger.
  useEffect(() => { if (!isLoading && visible.length > 0) setSettledTab(tab); }, [isLoading, visible.length, tab]);

  useEffect(() => {
    const source = flyFrom.current;
    flyFrom.current = null;
    if (!source || source !== detailId || !isDesktop || reducedMotion) return;
    const image = document.querySelector<HTMLImageElement>(`[data-queue-row="${CSS.escape(source)}"] [data-row-art] img`);
    const target = document.querySelector<HTMLElement>(`[data-review-hero="${CSS.escape(source)}"]`);
    return image && target ? flyArtwork(image, target) : undefined;
  }, [detailId, isDesktop, reducedMotion]);

  // Follows the event being checked until the admin takes over by scrolling, typing or clicking.
  useEffect(() => {
    if (!aiRunning || !following) return;
    const release = () => setFollowing(false);
    const options = { passive: true } as const;
    window.addEventListener("wheel", release, options);
    window.addEventListener("touchmove", release, options);
    window.addEventListener("pointerdown", release, options);
    return () => { window.removeEventListener("wheel", release); window.removeEventListener("touchmove", release); window.removeEventListener("pointerdown", release); };
  }, [aiRunning, following]);
  useEffect(() => {
    if (!aiRunning || !following || !isDesktop || !aiActiveId) return;
    setSelectedId(aiActiveId);
    document.querySelector(`[data-queue-row="${CSS.escape(aiActiveId)}"]`)?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
  }, [aiRunning, following, isDesktop, aiActiveId, reducedMotion]);
  const aiStatus = aiRun.status;
  const bandRef = useRef<HTMLElement>(null);
  const followingRef = useRef(following);
  useEffect(() => { followingRef.current = following; }, [following]);
  useEffect(() => {
    if (aiStatus !== "finished") return;
    setAnnouncement("Validação com IA concluída. Veja o resumo no topo.");
    setChosenSort("risk");
    // Still watching: bring the summary at the top into view.
    if (followingRef.current) {
      setSelectedId(null);
      bandRef.current?.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
    }
    setFollowing(false);
  }, [aiStatus, reducedMotion]);

  const moveFocus = useCallback((target: "detail" | "queue", id?: string | null) => {
    window.clearTimeout(focusTimer.current);
    focusTimer.current = window.setTimeout(() => {
      skipFocusRestore.current = false;
      const heading = target === "detail" && id ? document.querySelector<HTMLElement>(`[data-review-heading="${CSS.escape(id)}"]`) : null;
      if (heading) heading.focus({ preventScroll: true });
      else queueRef.current?.focus();
    }, 60);
  }, []);
  const onDialogCloseAutoFocus = useCallback((event: Event) => { if (skipFocusRestore.current) event.preventDefault(); }, []);

  const changeTab = useCallback((next: QueueTab) => { releaseHold.current?.(false); setChosenTab(next); setChosenSort(null); setSelectedId(null); setActionError(""); setFollowing(false); }, []);
  const openEvent = useCallback((id: string) => { setFollowing(false); setSelectedId(id); setActionError(""); }, []);
  const openFromRow = useCallback((id: string) => { flyFrom.current = id; setFollowing(false); setSelectedId(id); setActionError(""); }, []);
  const toggleChecked = useCallback((id: string) => setCheckedIds(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; }), []);
  const openCorrection = useCallback((event: Evento) => setCorrectionEvent(event), []);
  const openDelete = useCallback((event: Evento) => setDeleteTargets([event]), []);

  function clearImported() {
    setImportedOnly(false);
    if (new URLSearchParams(window.location.search).has("importados")) window.history.replaceState(null, "", window.location.pathname);
  }

  /** Runs only after a server-confirmed decision: success moment, then row exit and the next pending event. */
  function advanceFrom(decidedIds: string[], order: Evento[], message: string, label: string) {
    const decided = new Set(decidedIds);
    const next = nextPendingId(order, decidedIds[0], decided);
    const nextEvent = next ? order.find(event => event.id === next) : null;
    setChosenTab(tab);
    setCheckedIds(current => new Set(Array.from(current).filter(id => !decided.has(id))));
    setDecidedCount(count => count + decidedIds.length);
    setAnnouncement(nextEvent ? `${message} Próximo: ${nextEvent.nome}.` : `${message} Não há outros eventos pendentes nesta lista.`);
    skipFocusRestore.current = true;
    const release = (restoreFocus: boolean) => {
      window.clearTimeout(holdTimer.current);
      releaseHold.current = null;
      setSuccess(null);
      setConfirmedExitIds(decided);
      setLayoutTick(value => value + 1);
      setSelectedId(current => (current === null || decided.has(current)) ? next : current);
      if (!restoreFocus) { skipFocusRestore.current = false; return; }
      if ((document.activeElement as HTMLElement | null)?.closest?.("[data-queue-row]")) { skipFocusRestore.current = false; return; }
      moveFocus(next ? "detail" : "queue", next);
    };
    if (reducedMotion) { release(true); return; }
    releaseHold.current = release;
    setSuccess({ ids: decided, order, tab, label, nextName: nextEvent?.nome ?? null });
    holdTimer.current = window.setTimeout(() => release(true), successHoldMs);
  }

  async function publish(event: Evento) {
    if (lock.current || releaseHold.current) return;
    lock.current = true;
    setBusyId(event.id);
    setActionError("");
    const order = visible;
    try {
      const result = await actions.validate([event.id], adminId);
      if (result.status !== "success") { setActionError(result.message || "Não foi possível publicar o evento."); return; }
      const validated = result.validatedEventIds ?? [];
      if (!validated.includes(event.id)) {
        setActionError("Este evento já não está em análise. A lista foi atualizada.");
        await onRefresh();
        return;
      }
      onEventsChange(list => list.map(item => item.id === event.id ? { ...item, validate: true, status: "PUBLISHED", reviewNote: null } : item));
      onChanged({ validatedEventIds: validated });
      toast.success("Evento publicado.");
      advanceFrom([event.id], order, "Evento publicado.", "Publicado");
    } catch {
      setActionError("Não foi possível publicar o evento. Tente novamente.");
    } finally {
      lock.current = false;
      setBusyId(null);
    }
  }

  const publishRef = useRef(publish);
  publishRef.current = publish;
  const publishFromRow = useCallback((event: Evento) => void publishRef.current(event), []);

  async function publishChecked() {
    const ids = checkedPending.map(event => event.id);
    if (!ids.length || lock.current || releaseHold.current) return;
    lock.current = true;
    setBulkBusy(true);
    const order = visible;
    try {
      const result = await actions.validate(ids, adminId);
      if (result.status !== "success") { toast.error(result.message || "Não foi possível publicar os eventos."); return; }
      const validated = result.validatedEventIds ?? [];
      onEventsChange(list => list.map(item => validated.includes(item.id) ? { ...item, validate: true, status: "PUBLISHED", reviewNote: null } : item));
      onChanged({ validatedEventIds: validated });
      if (validated.length === ids.length) toast.success(`${validated.length} evento(s) publicado(s).`);
      else toast.warning(`${validated.length} de ${ids.length} publicados. Os demais já não estavam em análise.`);
      if (validated.length) advanceFrom(validated, order, `${validated.length} evento(s) publicado(s).`, "Publicado");
    } catch {
      toast.error("Não foi possível publicar os eventos. Tente novamente.");
    } finally {
      lock.current = false;
      setBulkBusy(false);
    }
  }

  async function submitCorrection(event: Evento, reason: string) {
    if (lock.current || releaseHold.current) return "Aguarde a ação em andamento.";
    lock.current = true;
    setBusyId(event.id);
    const order = visible;
    try {
      const result = await actions.requestCorrection(event.id, reason);
      if (!result.success) return result.message || "Não foi possível solicitar a correção.";
      onEventsChange(list => list.map(item => item.id === event.id ? { ...item, status: "CHANGES_REQUESTED", reviewNote: reason } : item));
      onChanged();
      toast.success("Pedido de correção enviado ao promotor.");
      advanceFrom([event.id], order, "Pedido de correção enviado.", "Correção enviada");
      return null;
    } catch {
      return "Não foi possível solicitar a correção.";
    } finally {
      lock.current = false;
      setBusyId(null);
    }
  }

  async function confirmDelete(targets: Evento[]) {
    if (lock.current || releaseHold.current) return "Aguarde a ação em andamento.";
    lock.current = true;
    setBulkBusy(true);
    const ids = targets.map(event => event.id);
    const order = visible;
    try {
      const result = await actions.remove(ids, adminId);
      if (result.status !== "success") return result.message || "Não foi possível excluir.";
      onEventsChange(list => list.filter(item => !ids.includes(item.id)));
      onChanged();
      toast.success(ids.length === 1 ? "Evento excluído." : `${ids.length} eventos excluídos.`);
      advanceFrom(ids, order, ids.length === 1 ? "Evento excluído." : `${ids.length} eventos excluídos.`, "Excluído");
      return null;
    } catch {
      return "Não foi possível excluir os eventos.";
    } finally {
      lock.current = false;
      setBulkBusy(false);
    }
  }

  function startAiReview(targets: Evento[]) {
    if (aiRunning || !targets.length) return;
    setChosenTab("pending");
    setAiFilter(null);
    setActionError("");
    setCheckedIds(new Set());
    setAiRunIds(new Set(targets.map(event => event.id)));
    setAiSeenIds(noExitIds);
    // Deferred so this click's own pointer events do not end the follow mode.
    window.setTimeout(() => setFollowing(true), 0);
    setAnnouncement(`Validação com IA iniciada para ${targets.length} ${targets.length === 1 ? "evento" : "eventos"}.`);
    void startAiRun(targets.map(event => event.id));
  }

  async function confirmAiBulk(bulk: AiBulk) {
    if (lock.current || releaseHold.current) return "Aguarde a ação em andamento.";
    lock.current = true;
    setBulkBusy(true);
    const order = visible;
    const publish = bulk.kind === "publish";
    const changed: string[] = [];
    let failure: string | null = null;
    try {
      for (let start = 0; start < bulk.ids.length; start += AI_BATCH) changed.push(...await postAiBulk({ kind: bulk.kind, ids: bulk.ids.slice(start, start + AI_BATCH) }));
    } catch (error) {
      failure = error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente.";
    }
    try {
      if (changed.length) {
        const ids = new Set(changed);
        onEventsChange(list => publish ? list.map(item => ids.has(item.id) ? { ...item, validate: true, status: "PUBLISHED", reviewNote: null } : item) : list.filter(item => !ids.has(item.id)));
        onChanged(publish ? { validatedEventIds: changed } : undefined);
        const message = publish ? `${changed.length} evento(s) publicado(s).` : `${changed.length} evento(s) vencido(s) retirado(s) da fila.`;
        if (changed.length === bulk.ids.length) toast.success(message);
        else toast.warning(`${message} ${bulk.ids.length - changed.length} ficaram na fila.`);
        setAiFilter(null);
        advanceFrom(changed, order, message, publish ? "Publicado" : "Retirado");
        return null;
      }
      if (failure) return failure;
      await onRefresh();
      return "Nenhum evento foi alterado: eles mudaram depois da validação. A lista foi atualizada.";
    } finally {
      lock.current = false;
      setBulkBusy(false);
    }
  }

  async function refresh() {
    setRefreshing(true);
    try { await onRefresh(); } finally { setRefreshing(false); }
  }

  function stepDetail(direction: -1 | 1) {
    if (!visible.length) return;
    const next = visible[(Math.max(detailIndex, 0) + direction + visible.length) % visible.length];
    openEvent(next.id);
    moveFocus("detail", next.id);
  }

  function onQueueKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const current = (event.target as HTMLElement).closest<HTMLElement>("[data-queue-row]");
    if (!current) return;
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-queue-row]"));
    const target = rows[rows.indexOf(current) + (event.key === "ArrowDown" ? 1 : -1)];
    if (!target) return;
    event.preventDefault();
    target.focus();
    if (isDesktop) openEvent(target.dataset.queueRow as string);
  }

  const holding = Boolean(success);
  const detailSuccess = success && detailEvent && success.ids.has(detailEvent.id) ? { label: success.label, nextName: success.nextName } : null;
  const detail = detailEvent ? <AdminReviewDetail event={detailEvent} now={now} position={detailIndex + 1} total={visible.length} busy={busyId === detailEvent.id || bulkBusy || holding || aiRun.active.has(detailEvent.id)} aiReview={aiRun.active.has(detailEvent.id) ? { items: aiRun.active.get(detailEvent.id) ?? [], done: aiRun.done, total: aiRun.total } : null} error={actionError} success={detailSuccess} onStep={stepDetail} onPublish={item => void publish(item)} onRequestCorrection={openCorrection} onDelete={openDelete} /> : null;
  const pendingScope = events.filter(event => isPending(event) && (!importedOnly || event.aiImport));
  const firstPending = sortQueue(pendingScope, defaultSort("pending"), now)[0];
  const aiScope = sortQueue(pendingScope, sort, now);
  const aiTargets = aiReviewTargets(aiScope);
  const aiRedo = aiTargets.length > 0 && Boolean(currentAiReview(aiTargets[0]));
  const tabLabel = queueTabs.find(item => item.id === tab)?.label ?? "";
  const progress = queueProgress(decidedCount, summary.pending);
  const showProgress = !isLoading && decidedCount > 0 && decidedCount + summary.pending > 0;
  const scanOf = (id: string): RowScan => aiRun.active.has(id) ? "scanning" : !aiRunIds.has(id) ? null : aiSeenIds.has(id) ? "done" : aiRunning ? "queued" : null;
  const headerStats: ReadonlyArray<{ id: QueueTab; label: string; value: number }> = [
    { id: "pending", label: summary.pending === 1 ? "pendente" : "pendentes", value: summary.pending },
    { id: "changes", label: "em correção", value: counts.changes },
    { id: "published", label: counts.published === 1 ? "publicado" : "publicados", value: counts.published },
  ];

  return <LazyMotion features={loadLayoutFeatures}><MotionConfig reducedMotion="user"><LayoutGroup id="admin-review">
    <div className="mx-auto w-full max-w-[1440px] px-3 pb-6 pt-4 sm:px-6 sm:pt-6 lg:px-8">
      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>

      {/* Slim header: title, the one connection indicator, real counts as shortcuts to their queues, and the next step. */}
      <header ref={bandRef} className="relative mb-3 scroll-mt-[calc(var(--site-header-height,76px)+1.5rem)] overflow-hidden rounded-[22px] border border-border bg-card px-4 py-3 shadow-[var(--em-shadow-card)] sm:px-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex min-w-0 items-center gap-3 max-sm:w-full">
            <h1 className="truncate text-xl font-semibold tracking-tight sm:text-[22px]">Revisão de eventos</h1>
            <LiveIndicator state={liveState} />
            <Button type="button" variant="ghost" size="icon" aria-label="Atualizar lista" title="Atualizar lista" disabled={refreshing || isLoading} className="-ml-1 shrink-0 text-muted-foreground max-sm:ml-auto" onClick={() => void refresh()}><RefreshCw className={`h-4 w-4 ${refreshing ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" /></Button>
          </div>
          {!isLoading && !(error && !events.length) && <ul aria-label="Resumo das filas" className="order-last flex w-full items-stretch divide-x divide-border overflow-hidden rounded-2xl border border-border xl:order-none xl:w-auto">
            {headerStats.map(stat => <li key={stat.id} className="min-w-0 flex-1 xl:flex-none">
              <button type="button" aria-pressed={tab === stat.id} onClick={() => changeTab(stat.id)} className={cn(tabAccent[stat.id], "flex min-h-12 w-full flex-col items-center justify-center px-2 text-sm leading-tight transition-colors hover:bg-muted/60 sm:min-h-11 sm:flex-row sm:justify-start sm:gap-1.5 sm:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none sm:justify-start", tab === stat.id && "bg-[hsl(var(--status)/0.08)]")}>
                {stat.id === "pending" ? (summary.pending > 0 ? <CountUp value={summary.pending} className="text-base font-bold tabular-nums text-[hsl(var(--status))]" /> : <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-300" strokeWidth={2.75} aria-hidden="true" />) : <span className="text-base font-bold tabular-nums">{stat.value}</span>}
                <span className="max-w-full truncate text-xs text-muted-foreground sm:text-sm">{stat.id === "pending" && summary.pending === 0 ? "fila zerada" : stat.label}</span>
              </button>
            </li>)}
          </ul>}
          <div className="ml-auto flex shrink-0 items-center gap-2 max-sm:w-full">
            {aiTargets.length > 0 && !aiRunning && <Button type="button" variant="outline" disabled={holding || bulkBusy || isLoading} aria-label={aiRedo ? `Validar de novo com IA ${aiTargets.length} ${aiTargets.length === 1 ? "evento" : "eventos"}` : `Validar com IA ${aiTargets.length} ${aiTargets.length === 1 ? "evento" : "eventos"}`} className="max-sm:min-w-0 max-sm:flex-1 max-sm:px-3 max-sm:text-[13px]" onClick={() => startAiReview(aiTargets)}><Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />{aiRedo ? "Validar de novo" : <>Validar com IA <span className="tabular-nums text-muted-foreground">({aiTargets.length})</span></>}</Button>}
            {firstPending && <Button type="button" variant="cta" disabled={holding} className="font-semibold transition-transform active:scale-[0.97] motion-reduce:transform-none motion-reduce:transition-none max-sm:min-w-0 max-sm:flex-1 max-sm:px-3 max-sm:text-[13px]" onClick={() => { if (tab !== "pending") changeTab("pending"); setChosenSort(null); openEvent(firstPending.id); moveFocus("detail", firstPending.id); }}>Revisar próximo</Button>}
          </div>
        </div>
        {aiRunning && <AiRunHud run={aiRun} onStop={stopAiRun} />}
        {showProgress && <div role="progressbar" aria-label="Decisões desta sessão" aria-valuemin={0} aria-valuemax={decidedCount + summary.pending} aria-valuenow={decidedCount} className="absolute inset-x-0 bottom-0 h-[3px] bg-muted"><m.div initial={false} animate={{ scaleX: progress }} transition={{ duration: 0.5, ease: reviewEase }} style={{ transformOrigin: "left" }} className="h-full w-full bg-cta" /></div>}
      </header>

      {liveState === "offline" && <div className="mb-3 flex items-center gap-2 rounded-[16px] border border-amber-300/60 bg-amber-50 py-1 pl-3 pr-1 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"><WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" /><p role="status" className="min-w-0 flex-1">Atualizações automáticas indisponíveis. Atualize a lista para ver mudanças.</p><Button type="button" variant="ghost" size="sm" disabled={refreshing || isLoading} className="shrink-0 text-amber-950 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-500/15" onClick={() => void refresh()}>Atualizar</Button></div>}

      {!isLoading && <AiResultsStrip run={aiRun} counts={aiCounts} expired={expiredIds.length} filter={activeAiFilter} busy={bulkBusy || holding} onFilter={result => { if (tab !== "pending") changeTab("pending"); setAiFilter(result); setSelectedId(null); }} onPublish={() => setAiBulk({ kind: "publish", ids: events.filter(event => currentAiReview(event) === "approved").map(event => event.id) })} onArchive={() => setAiBulk({ kind: "archive", ids: expiredIds })} />}

      {isLoading ? <QueueSkeleton /> : error && !events.length ? <div role="alert" className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-[22px] border border-border bg-card p-6 text-center shadow-[var(--em-shadow-card)]"><AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" /><h2 className="text-lg font-semibold">A fila está indisponível</h2><p className="max-w-md text-sm text-muted-foreground">{error}</p><Button type="button" variant="outline" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? "Tentando..." : "Tentar novamente"}</Button></div> : <>
        {error && <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-sm"><p>Não foi possível atualizar. Exibindo os últimos dados carregados.</p><Button type="button" variant="ghost" disabled={refreshing} onClick={() => void refresh()}>Tentar novamente</Button></div>}
        <QueueTabs active={tab} counts={counts} onChange={changeTab} />

        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="relative col-span-2 block sm:col-span-1"><span className="sr-only">Buscar na fila</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input type="search" value={query} onChange={item => setQuery(item.target.value)} placeholder="Nome, organizador, local ou data" className="pl-9" /></label>
          <Button type="button" variant={importedOnly ? "secondary" : "outline"} aria-pressed={importedOnly} onClick={() => { if (importedOnly) clearImported(); else setImportedOnly(true); setSelectedId(null); }}><Globe className="h-4 w-4" aria-hidden="true" />Importados</Button>
          <Dropdown placement="bottom-end">
            <DropdownTrigger><HeroButton variant="bordered" aria-label={`Ordenar fila: ${queueSortLabels[sort]}`} className="h-11 min-w-0 justify-between gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground shadow-sm data-[hover=true]:border-primary/50 data-[hover=true]:bg-primary/[0.06]"><ArrowDownUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="truncate">{queueSortLabels[sort]}</span><ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /></HeroButton></DropdownTrigger>
            <DropdownMenu aria-label="Ordenar fila" selectionMode="single" disallowEmptySelection selectedKeys={new Set([sort])} onAction={key => setChosenSort(key as QueueSort)}>
              {(Object.keys(queueSortLabels) as QueueSort[]).map(key => <DropdownItem key={key} className="min-h-11">{queueSortLabels[key]}</DropdownItem>)}
            </DropdownMenu>
          </Dropdown>
        </div>

        {importedOnly && tab === "pending" && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-1 text-sm"><p className="font-semibold">Importados aguardando validação <span className="font-normal text-muted-foreground">· {visible.length}</span></p><Link href="/EventsCreated" onClick={() => setImportedOnly(false)} className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline">Ver todos</Link></div>}

        <div className={`grid items-start gap-4 ${visible.length ? "lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_460px]" : ""}`}>
          <div ref={queueRef} id={queuePanelId} role="tabpanel" tabIndex={-1} aria-labelledby={queueTabLabelId(tab)} className="min-w-0 overflow-hidden rounded-[22px] border border-border bg-card focus:outline-none focus-visible:ring-2 focus-visible:ring-ring shadow-[var(--em-shadow-card)]">
            {visible.length > 0 && <div className="flex min-h-11 flex-wrap items-center gap-x-2 border-b border-border py-0.5 pl-1 pr-2 sm:pl-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-1 pr-2 text-xs font-medium text-muted-foreground"><span className="flex size-11 items-center justify-center"><input ref={selectAllRef} type="checkbox" checked={allChecked} disabled={bulkBusy || holding} onChange={() => setCheckedIds(allChecked ? new Set() : new Set(visible.map(event => event.id)))} aria-label={`Selecionar todos os ${visible.length} eventos de ${tabLabel}`} className="size-4 rounded accent-[hsl(var(--primary))]" /></span>{checkedVisible.length ? `${checkedVisible.length} selecionado(s)` : `${visible.length} ${visible.length === 1 ? "evento" : "eventos"} · ${queueSortLabels[sort].toLocaleLowerCase("pt-BR")}`}</label>
              {checkedVisible.length > 0 && <div className="ml-auto flex flex-wrap items-center gap-1">
                {checkedPending.length > 0 && !aiRunning && <Button type="button" variant="ghost" size="sm" disabled={bulkBusy || holding} onClick={() => startAiReview(checkedPending)}><Sparkles className="h-4 w-4" aria-hidden="true" />Validar com IA ({checkedPending.length})</Button>}
                {checkedPending.length > 0 && <Button type="button" variant="ghost" size="sm" disabled={bulkBusy || holding} onClick={() => void publishChecked()}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Publicar ({checkedPending.length})</Button>}
                <Button type="button" variant="ghost" size="sm" disabled={bulkBusy || holding} className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setDeleteTargets(checkedVisible)}><Trash2 className="h-4 w-4" aria-hidden="true" />Excluir ({checkedVisible.length})</Button>
              </div>}
            </div>}
            {visible.length ? <><ul key={tab} aria-label={`Eventos em ${tabLabel}`} onKeyDown={onQueueKeyDown} className="divide-y divide-border"><AnimatePresence custom={confirmedExitIds}>{visible.map((event, index) => { const scan = scanOf(event.id); return <QueueRow key={event.id} event={event} index={index} now={now} showStatus={tab === "all"} selected={detailId === event.id} checked={checkedIds.has(event.id)} disabled={bulkBusy || holding} entrance={entrance} layoutTick={layoutTick} scan={scan} scanStep={scan === "scanning" ? aiStepLabel(aiRun.active.get(event.id) ?? []) : undefined} successLabel={success?.ids.has(event.id) ? success.label : undefined} onOpen={openFromRow} onToggle={toggleChecked} onPublish={publishFromRow} onRequestCorrection={openCorrection} />; })}</AnimatePresence></ul>
              {isDesktop && visible.length > 0 && <p className="flex items-center gap-1.5 border-t border-border px-4 py-2.5 text-xs text-muted-foreground"><kbd className="rounded-md border border-border bg-muted px-1.5 font-sans">↑</kbd><kbd className="rounded-md border border-border bg-muted px-1.5 font-sans">↓</kbd>percorrem a fila e abrem cada evento ao lado</p>}</>
              : <div className="flex min-h-72 flex-col items-center justify-center gap-2 p-6 text-center">{tab === "pending" && !hasFilters ? <QueueClearedMark /> : <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden="true" />}<h2 className={tab === "pending" && !hasFilters ? "text-xl font-semibold tracking-tight" : "font-semibold"}>{hasFilters ? "Nada com estes filtros" : emptyCopy[tab].title}</h2><p className="max-w-sm text-sm text-muted-foreground">{hasFilters ? "Ajuste a busca ou remova os filtros." : tab === "pending" && decidedCount > 0 ? `Você decidiu ${decidedCount} ${decidedCount === 1 ? "evento" : "eventos"} nesta sessão.` : emptyCopy[tab].text}</p>{hasFilters ? <Button type="button" variant="outline" onClick={() => { setQuery(""); setAiFilter(null); clearImported(); }}>Limpar filtros</Button> : tab === "pending" ? <Button type="button" variant="outline" onClick={() => changeTab("published")}>Ver publicados</Button> : null}</div>}
          </div>

          {isDesktop && detail && <aside data-review-detail aria-label="Revisão do evento" className="sticky top-[calc(var(--site-header-height,76px)+1rem)] h-[calc(100dvh-var(--site-header-height,76px)-2rem)] overflow-hidden rounded-[22px] border border-border bg-card shadow-[var(--em-shadow-card)]">{detail}</aside>}
        </div>
      </>}

      {/* Phones and tablets: full-height sheet above the bottom navigation, decision bar fixed at its base. */}
      {!isDesktop && <Sheet open={Boolean(detailEvent)} onOpenChange={open => { if (!open) { setSelectedId(null); setActionError(""); } }}>
        <SheetContent side="bottom" onCloseAutoFocus={onDialogCloseAutoFocus} className="z-[110] flex h-[calc(100dvh-0.75rem)] max-h-[100dvh] flex-col gap-0 rounded-t-[22px] bg-card p-0 [&>button:first-of-type]:right-1.5 [&>button:first-of-type]:top-1.5 [&>button:first-of-type]:z-30 [&>button:first-of-type]:flex [&>button:first-of-type]:size-11 [&>button:first-of-type]:items-center [&>button:first-of-type]:justify-center [&>button:first-of-type]:rounded-full data-[state=open]:duration-200 motion-reduce:!animate-none motion-reduce:!transition-none">
          <SheetTitle className="sr-only">Revisão do evento{detailEvent ? `: ${detailEvent.nome}` : ""}</SheetTitle>
          <SheetDescription className="sr-only">Confira os dados e decida sem sair da fila.</SheetDescription>
          <span aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/25" />
          {detail}
        </SheetContent>
      </Sheet>}

      <CorrectionDialog event={correctionEvent} onClose={() => setCorrectionEvent(null)} onSubmit={submitCorrection} onCloseAutoFocus={onDialogCloseAutoFocus} />
      <AiBulkDialog bulk={aiBulk} onClose={() => setAiBulk(null)} onConfirm={confirmAiBulk} onCloseAutoFocus={onDialogCloseAutoFocus} />
      <DeleteDialog events={deleteTargets} onClose={() => setDeleteTargets([])} onConfirm={confirmDelete} onCloseAutoFocus={onDialogCloseAutoFocus} />
    </div>
  </LayoutGroup></MotionConfig></LazyMotion>;
}

const liveCopy = {
  live: { label: "Ao vivo", dot: "bg-emerald-500", sr: "Atualizações em tempo real ativas." },
  connecting: { label: "Conectando…", dot: "bg-amber-500 motion-safe:animate-pulse", sr: "Conectando as atualizações em tempo real." },
  offline: { label: "Sem tempo real", dot: "bg-muted-foreground/60", sr: "Atualizações em tempo real indisponíveis." },
} as const;

/** The workspace's only connection indicator. */
function LiveIndicator({ state }: { state: LiveState }) {
  const copy = liveCopy[state];
  return <p role="status" aria-live="polite" title={copy.label} className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 text-xs font-medium text-muted-foreground max-sm:w-7 max-sm:justify-center max-sm:px-0">
    <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", copy.dot)} /><span aria-hidden="true" className="max-sm:hidden">{copy.label}</span><span className="sr-only">{copy.sr}</span>
  </p>;
}
