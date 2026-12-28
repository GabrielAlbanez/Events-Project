import Link from "next/link";
import { BadgeDollarSign, ChevronRight, FileSearch, Flag, TrendingUp } from "lucide-react";

const shortcuts = [
  { href: "/admin/eventos-ia", title: "Importar eventos", text: "Busque eventos reais e revise.", icon: FileSearch },
  { href: "/admin/destaques", title: "Destaques pagos", text: "Confira Pix e ative destaques.", icon: BadgeDollarSign },
  { href: "/admin/crescimento", title: "Crescimento", text: "Funil de vendas e depoimentos.", icon: TrendingUp },
  { href: "/admin/reports", title: "Denúncias", text: "Analise o que foi denunciado.", icon: Flag },
];

/** The other admin pages. The whole card is the link. */
export function AdminShortcutGrid() {
  return <nav aria-label="Atalhos da administração">
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {shortcuts.map(({ href, title, text, icon: Icon }) => <li key={href}>
        <Link href={href} className="flex h-full min-h-[72px] items-center gap-3 rounded-[var(--em-radius-card)] border border-border bg-card p-4 shadow-[var(--em-shadow-card)] transition-[transform,box-shadow,border-color] duration-150 hover:border-primary/40 hover:shadow-[var(--em-shadow-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[.99] motion-reduce:transition-none">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--em-radius-tile)] bg-primary/10 text-brand"><Icon className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold leading-5 text-foreground">{title}</span><span className="mt-0.5 block text-sm leading-5 text-muted-foreground">{text}</span></span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      </li>)}
    </ul>
  </nav>;
}
