"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { CalendarHeart } from "lucide-react";
import { toast, type TypeOptions } from "react-toastify";
import { Button } from "@/components/ui/button";
import { getDigestSettings, saveDigestSettings } from "@/app/(actions)/digest/action";
import type { DigestSettingsState } from "@/lib/services/digestSettings";

export const DIGEST_SECTION_ID = "resumo-fim-de-semana";
/** `/notificacoes?resumo=Campinas%2C%20SP#resumo-fim-de-semana` pre-fills the city; it never turns the digest on. */
export const DIGEST_CITY_PARAM = "resumo";

const notify = (text: string, type: TypeOptions) => toast(text, { type, toastId: `digest:${text}` });

/** Opt-in weekly digest: off by default, one city, push and/or e-mail. Saving records consent; turning off deletes it. */
export default function DigestSettings() {
  const { data: session, status } = useSession();
  const userId = status === "authenticated" ? session?.user?.id : undefined;
  const ids = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const [state, setState] = useState<DigestSettingsState | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [city, setCity] = useState("");
  const [viaPush, setViaPush] = useState(true);
  const [viaEmail, setViaEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setLoadError(false);
    getDigestSettings()
      .then((result) => {
        if (!active) return;
        setState(result);
        const saved = result.preference;
        const requested = new URLSearchParams(window.location.search).get(DIGEST_CITY_PARAM);
        const prefill = requested && result.cities.includes(requested) ? requested : "";
        setEnabled(Boolean(saved));
        setCity(saved?.city ?? prefill);
        setViaPush(saved?.viaPush ?? true);
        setViaEmail(saved?.viaEmail ?? false);
        if (requested && window.location.hash === `#${DIGEST_SECTION_ID}`) sectionRef.current?.scrollIntoView({ block: "start" });
      })
      .catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [userId, reload]);

  async function save(next: boolean) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const result = await saveDigestSettings(next ? { enabled: true, city, viaPush, viaEmail } : { enabled: false });
      if (!result.success) { setError(result.message); return; }
      setState((previous) => (previous ? { ...previous, preference: result.preference } : previous));
      setEnabled(Boolean(result.preference));
      notify(result.message, "success");
    } catch {
      setError("Não foi possível salvar agora. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  function toggle(next: boolean) {
    setError("");
    // Turning off a saved digest takes effect at once; turning on only opens the form, which needs a "Salvar".
    if (!next && state?.preference) { void save(false); return; }
    setEnabled(next);
  }

  if (!userId) return null;
  const saved = state?.preference ?? null;
  const emailBlocked = state ? !state.emailVerified || !state.emailAvailable : true;
  const emailHint = !state ? "" : !state.emailAvailable ? "O envio por e-mail está indisponível no momento." : !state.emailVerified ? "Confirme seu e-mail para receber o resumo por e-mail." : "";
  const dirty = !saved || saved.city !== city || saved.viaPush !== viaPush || saved.viaEmail !== viaEmail;
  const box = "size-4 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <section ref={sectionRef} id={DIGEST_SECTION_ID} aria-labelledby={`${ids}-title`} className="scroll-mt-24 rounded-[22px] border bg-card p-4 shadow-[var(--em-shadow-card)] sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><CalendarHeart className="size-[18px]" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={`${ids}-title`} className="text-sm font-semibold">Eventos do fim de semana</h2>
            {saved && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">Ativo</span>}
          </div>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">Toda quinta, até 5 eventos do fim de semana na sua cidade. Cancele quando quiser.</p>
          {loadError ? (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm"><span>Não foi possível carregar esta opção.</span><Button variant="outline" className="min-h-11" onClick={() => setReload((value) => value + 1)}>Tentar novamente</Button></div>
          ) : !state ? (
            <div className="mt-3 h-3 w-36 rounded bg-muted motion-safe:animate-pulse" role="status" aria-label="Carregando preferências do resumo" />
          ) : (
            <div className="mt-3 space-y-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
                <input type="checkbox" role="switch" aria-checked={enabled} checked={enabled} disabled={busy} onChange={(event) => toggle(event.target.checked)} className={box} />
                Receber os eventos do fim de semana
              </label>
              {enabled && (
                <div className="space-y-3 rounded-2xl border bg-muted/20 p-3 sm:p-4">
                  {state.cities.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Ainda não há cidades com eventos publicados. Volte em breve.</p>
                  ) : (
                    <div className="space-y-1.5">
                      <label htmlFor={`${ids}-city`} className="text-sm font-medium">Cidade</label>
                      <select id={`${ids}-city`} value={city} onChange={(event) => setCity(event.target.value)} disabled={busy} className="block min-h-11 w-full max-w-sm rounded-xl border bg-background px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                        <option value="">Escolha uma cidade</option>
                        {state.cities.map((name) => <option key={name} value={name}>{name}</option>)}
                      </select>
                    </div>
                  )}
                  <fieldset className="space-y-1">
                    <legend className="text-sm font-medium">Como receber</legend>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                      <input type="checkbox" checked={viaPush} disabled={busy} onChange={(event) => setViaPush(event.target.checked)} className={box} />
                      <span>Notificação no celular <span className="block text-xs text-muted-foreground">Também aparece na sua central de notificações.</span></span>
                    </label>
                    <label className={`flex min-h-11 items-center gap-3 text-sm ${emailBlocked && !viaEmail ? "cursor-not-allowed opacity-70" : "cursor-pointer"}`}>
                      <input type="checkbox" checked={viaEmail} disabled={busy || (emailBlocked && !viaEmail)} onChange={(event) => setViaEmail(event.target.checked)} className={box} />
                      <span>E-mail{emailHint && <span className="block text-xs text-muted-foreground">{emailHint}</span>}</span>
                    </label>
                  </fieldset>
                  {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                  <div className="flex flex-wrap gap-2">
                    <Button className="min-h-11" disabled={busy || !city || (!viaPush && !viaEmail) || !dirty} onClick={() => void save(true)}>{busy ? "Salvando…" : saved ? "Salvar alterações" : "Ativar resumo"}</Button>
                    {saved && <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => void save(false)}>Desligar</Button>}
                  </div>
                </div>
              )}
              {!enabled && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
