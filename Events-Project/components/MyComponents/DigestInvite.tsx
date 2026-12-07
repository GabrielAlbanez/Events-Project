"use client";
import Link from "next/link";
import { toast } from "react-toastify";
import { hasDigestPreference } from "@/app/(actions)/digest/action";
import { DIGEST_CITY_PARAM, DIGEST_SECTION_ID } from "./DigestSettings";

const SHOWN_KEY = "eventmap:digest-invite-v1";
let checking = false;

function alreadyShown(): boolean {
  try { return window.localStorage.getItem(SHOWN_KEY) !== null; } catch { return true; }
}
function markShown() {
  try { window.localStorage.setItem(SHOWN_KEY, new Date().toISOString()); } catch { /* private mode: it simply may show again */ }
}

/**
 * After saving an event or confirming attendance: one discreet invite, once per browser, only when the person has no
 * digest preference yet. The button only opens the settings with the city filled in; it never turns anything on.
 */
export async function inviteToDigest(city: string | null | undefined): Promise<void> {
  if (!city || checking || alreadyShown()) return;
  checking = true;
  try {
    // A failed check (offline, server error) says nothing about the preference: skip this time, try again on a later save.
    const hasPreference = await hasDigestPreference().catch(() => null);
    if (hasPreference === null || alreadyShown()) return;
    markShown();
    if (hasPreference) return;
    const href = `/notificacoes?${DIGEST_CITY_PARAM}=${encodeURIComponent(city)}#${DIGEST_SECTION_ID}`;
    toast.info(
      <div className="space-y-2 text-sm">
        <p>Quer saber o que rola no fim de semana? Toda quinta, até 5 eventos na sua cidade.</p>
        <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">Quero receber os eventos do fim de semana em {city.split(",")[0]}</Link>
      </div>,
      { toastId: "digest-invite", autoClose: 12000 },
    );
  } finally {
    checking = false;
  }
}
