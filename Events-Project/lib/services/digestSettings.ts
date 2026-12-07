import { unstable_cache } from "next/cache";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { catalogOptions } from "@/lib/eventCity";
import { isMailConfigured } from "@/lib/mail/transport";
import type { ResolveCurrentUser } from "@/lib/services/authContext";

export type DigestPreferenceDTO = { city: string; viaPush: boolean; viaEmail: boolean };
export type DigestSettingsState = { signedIn: boolean; preference: DigestPreferenceDTO | null; cities: string[]; emailVerified: boolean; emailAvailable: boolean };
export type DigestSaveResult = { success: boolean; message: string; preference: DigestPreferenceDTO | null };

const CITY_LIMIT = 80;
const today = () => new Date().toISOString().slice(0, 10);

/** Cities of the published catalog, most frequent first: the same list the home filters use. Cached for an hour. */
const loadCatalogCities = unstable_cache(
  async (): Promise<string[]> => {
    const rows = await prisma.events.findMany({ where: { status: "PUBLISHED", dataFim: { gte: today() } }, select: { endereco: true, category: true }, take: 5_000 });
    return catalogOptions(rows).cities.slice(0, CITY_LIMIT);
  },
  ["digest-catalog-cities-v1"],
  { revalidate: 3600 },
);

export async function digestCities(): Promise<string[]> {
  return loadCatalogCities().catch(() => []);
}

const toDTO = (row: { city: string; viaPush: boolean; viaEmail: boolean }): DigestPreferenceDTO => ({ city: row.city, viaPush: row.viaPush, viaEmail: row.viaEmail });

export async function getDigestSettings(resolveCurrentUser: ResolveCurrentUser): Promise<DigestSettingsState> {
  const user = await resolveCurrentUser();
  if (!user) return { signedIn: false, preference: null, cities: [], emailVerified: false, emailAvailable: false };
  const [row, account, cities] = await Promise.all([
    prisma.digestPreference.findUnique({ where: { userId: user.id }, select: { city: true, viaPush: true, viaEmail: true } }),
    prisma.user.findUnique({ where: { id: user.id }, select: { email: true, emailVerified: true } }),
    digestCities(),
  ]);
  // A saved city that left the catalog stays selectable, so saving other changes never fails because of it.
  const list = row && !cities.includes(row.city) ? [row.city, ...cities] : cities;
  return { signedIn: true, preference: row ? toDTO(row) : null, cities: list, emailVerified: Boolean(account?.email) && account?.emailVerified === true, emailAvailable: isMailConfigured() };
}

/** For the one-time invite: true when the person already has a preference (or is signed out). */
export async function hasDigestPreference(resolveCurrentUser: ResolveCurrentUser): Promise<boolean> {
  const user = await resolveCurrentUser();
  if (!user) return true;
  return (await prisma.digestPreference.count({ where: { userId: user.id } })) > 0;
}

const saveSchema = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(false) }),
  z.object({ enabled: z.literal(true), city: z.string().trim().min(3).max(120), viaPush: z.boolean(), viaEmail: z.boolean() }),
]);
export type DigestSaveInput = z.input<typeof saveSchema>;

/** Turning it on validates the city against the catalog list and records the consent time; turning it off deletes the row. */
export async function saveDigestSettings(input: unknown, resolveCurrentUser: ResolveCurrentUser): Promise<DigestSaveResult> {
  const user = await resolveCurrentUser();
  if (!user) return { success: false, message: "Entre para configurar o resumo.", preference: null };
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { success: false, message: "Confira a cidade e os canais escolhidos.", preference: null };
  const data = parsed.data;
  try {
    if (!data.enabled) {
      await prisma.digestPreference.deleteMany({ where: { userId: user.id } });
      return { success: true, message: "Resumo do fim de semana desligado.", preference: null };
    }
    if (!data.viaPush && !data.viaEmail) return { success: false, message: "Escolha pelo menos um canal: notificação ou e-mail.", preference: null };
    // Without SMTP the e-mail would never go out: refuse it instead of saving a channel that silently does nothing.
    if (data.viaEmail && !isMailConfigured()) return { success: false, message: "O envio por e-mail está indisponível no momento. Desmarque o e-mail e use a notificação.", preference: null };
    const [current, cities, account] = await Promise.all([
      prisma.digestPreference.findUnique({ where: { userId: user.id }, select: { city: true } }),
      digestCities(),
      prisma.user.findUnique({ where: { id: user.id }, select: { email: true, emailVerified: true } }),
    ]);
    if (!cities.includes(data.city) && current?.city !== data.city) return { success: false, message: "Escolha uma cidade da lista.", preference: null };
    if (data.viaEmail && !(account?.email && account.emailVerified === true)) return { success: false, message: "Confirme seu e-mail antes de receber o resumo por e-mail.", preference: null };
    const values = { city: data.city, viaPush: data.viaPush, viaEmail: data.viaEmail, consentAt: new Date() };
    const row = await prisma.digestPreference.upsert({ where: { userId: user.id }, create: { userId: user.id, ...values }, update: values, select: { city: true, viaPush: true, viaEmail: true } });
    return { success: true, message: "Pronto. Toda quinta você recebe os eventos do fim de semana.", preference: toDTO(row) };
  } catch {
    return { success: false, message: "Não foi possível salvar agora. Tente novamente.", preference: null };
  }
}

/** One-click unsubscribe (no login): deletes the preference of a verified token's user. Idempotent. */
export async function unsubscribeDigest(userId: string): Promise<void> {
  await prisma.digestPreference.deleteMany({ where: { userId } });
}
