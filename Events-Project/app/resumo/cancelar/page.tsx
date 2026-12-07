import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, MailX } from "lucide-react";
import { verifyDigestToken } from "@/lib/digestToken";

export const metadata: Metadata = { title: "Cancelar o resumo do fim de semana", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ token?: string | string[]; status?: string | string[] }> };

const linkClass = "inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Works without login. Opening the page changes nothing; the button posts the signed token. */
export default async function CancelDigestPage({ searchParams }: Props) {
  const params = await searchParams;
  const status = first(params.status);
  const token = first(params.token);
  const valid = Boolean(verifyDigestToken(token));
  const done = status === "ok";
  const heading = done ? "Pronto, você não vai mais receber o resumo" : status === "erro" ? "Não foi possível cancelar agora" : status === "invalido" || !valid ? "Link inválido" : "Cancelar o resumo do fim de semana";
  const text = done
    ? "Você pode ligar de novo quando quiser, na página de notificações da sua conta."
    : status === "erro"
      ? "Tente de novo em alguns minutos pelo link do e-mail, ou desligue o resumo na página de notificações da sua conta."
      : status === "invalido" || !valid
        ? "Este link não é válido ou está incompleto. Abra o link do e-mail mais recente ou desligue o resumo na página de notificações da sua conta."
        : "Você deixa de receber, toda quinta, os eventos do fim de semana na sua cidade. Nada mais muda na sua conta.";
  const Icon = done ? CheckCircle2 : MailX;
  return (
    <div className="w-full min-w-0 px-4 py-10 sm:px-6 lg:px-10 lg:py-16">
      <section aria-labelledby="digest-cancel-title" className="mx-auto max-w-xl rounded-[26px] border bg-card p-6 shadow-[var(--em-shadow-card)] sm:p-10">
        <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-brand"><Icon className="size-6" aria-hidden="true" /></span>
        <h1 id="digest-cancel-title" className="text-2xl font-bold tracking-[-0.02em]">{heading}</h1>
        <p className="mt-3 leading-7 text-muted-foreground" role={done ? "status" : undefined}>{text}</p>
        {!status && valid && (
          <form method="post" action="/api/digest/unsubscribe" className="mt-6">
            <input type="hidden" name="token" value={token} />
            <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">Cancelar o resumo</button>
          </form>
        )}
        <div className="mt-6 flex flex-wrap gap-x-6">
          <Link href="/" className={linkClass}>Explorar eventos</Link>
          <Link href="/notificacoes#resumo-fim-de-semana" className={linkClass}>Minhas notificações</Link>
        </div>
      </section>
    </div>
  );
}
