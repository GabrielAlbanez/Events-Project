import { AlertCircle, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";

const shape = "rounded-full bg-muted";
const bar = `${shape} motion-safe:animate-pulse`;

/**
 * First load of the accounts: one shape per account of a page, with the heights of the real cards (phone), rows (computer)
 * and page buttons in `UserTable` and `/admin`, so the page keeps its height when the accounts arrive.
 * Each card or row pulses as one piece: a page of them would be hundreds of separate animations.
 */
export function UsersSkeleton({ rows }: { rows: number }) {
  const items = Array.from({ length: rows }, (_, index) => index);
  return <div aria-hidden="true">
    <div className="grid gap-4 lg:hidden">{items.map(index => <div key={index} className="rounded-xl border border-border bg-card p-4"><div className="motion-safe:animate-pulse">
      <div className="flex min-h-[58px] items-center gap-3 sm:min-h-11"><span className={`h-11 w-11 shrink-0 ${shape}`} /><span className="grid flex-1 gap-2"><span className={`h-3.5 w-1/2 ${shape}`} /><span className={`h-3 w-3/4 ${shape}`} /></span></div>
      <div className="mt-4 flex gap-6 border-t border-border pt-4"><span className={`mt-6 h-11 w-28 ${shape}`} /><span className={`mt-6 h-7 w-20 ${shape}`} /></div>
      <div className="mt-4 grid gap-2 border-t border-border pt-10 sm:grid-cols-2">{[0, 1, 2, 3].map(action => <span key={action} className={`h-11 ${shape}`} />)}</div>
    </div></div>)}</div>
    <div className="hidden lg:block"><div className="h-10 border-b border-border" />{items.map(index => <div key={index} className="h-14 border-b border-border px-3"><div className="flex h-full items-center gap-3 motion-safe:animate-pulse"><span className={`h-10 w-10 shrink-0 ${shape}`} /><span className="grid flex-1 gap-2"><span className={`h-3.5 w-40 ${shape}`} /><span className={`h-3 w-56 ${shape}`} /></span><span className={`h-8 w-24 ${shape}`} /><span className={`h-8 w-64 ${shape}`} /></div></div>)}</div>
    <div className="mt-5 flex h-[76px] flex-col justify-between sm:h-11 sm:flex-row sm:items-center"><span className={`h-4 w-40 ${bar}`} /><span className={`h-11 w-60 ${bar}`} /></div>
  </div>;
}

export function UsersEmpty({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return <div className="flex flex-col items-center px-4 py-12 text-center">
    <UsersRound className="h-10 w-10 text-muted-foreground/60" aria-hidden="true" />
    <p className="mt-4 font-semibold text-foreground">{filtered ? "Nenhum usuário encontrado" : "Nenhum usuário cadastrado ainda."}</p>
    {filtered && <><p className="mt-1 text-sm text-muted-foreground">Tente outro nome ou e-mail.</p><Button type="button" variant="outline" className="mt-5" onClick={onClear}>Limpar busca</Button></>}
  </div>;
}

export function UsersError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div role="alert" className="flex flex-col gap-3 rounded-xl border border-dashed border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
    <p className="flex items-start gap-2 text-sm text-foreground"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />{message}</p>
    <Button type="button" variant="outline" className="shrink-0 self-start sm:self-auto" onClick={onRetry}>Tentar de novo</Button>
  </div>;
}

/** The session is still loading: the title and the first card, with nothing that only an admin can see. */
export function AdminPageSkeleton() {
  return <>
    <p role="status" className="sr-only">Preparando o painel...</p>
    <div aria-hidden="true"><span className={`block h-5 w-36 ${bar}`} /><span className={`mt-2 block h-9 w-64 max-w-full sm:h-10 ${bar}`} /><span className={`mt-2 block h-6 w-52 ${bar}`} /></div>
    <div aria-hidden="true"><span className={`mb-3 block h-5 w-32 ${bar}`} /><span className="block h-[86px] rounded-[var(--em-radius-card)] bg-muted motion-safe:animate-pulse" /></div>
  </>;
}
