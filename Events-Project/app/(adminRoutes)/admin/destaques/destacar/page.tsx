import type { Metadata } from "next";
import AdminGrantPromotion from "@/components/MyComponents/promotions/AdminGrantPromotion";

export const metadata: Metadata = { title: "Destacar evento" };

type AdminGrantPromotionPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const MAX_EVENT_ID_LENGTH = 64;

export default async function AdminGrantPromotionPage({ searchParams }: AdminGrantPromotionPageProps) {
  // Shortcut from the event page: /admin/destaques/destacar?evento=<id>. The server action validates the id again.
  const { evento } = await searchParams;
  const initialEventId = typeof evento === "string" && evento.length > 0 && evento.length <= MAX_EVENT_ID_LENGTH ? evento : undefined;
  // Keyed by the id so a new ?evento= starts a fresh preselection.
  return <AdminGrantPromotion key={initialEventId ?? "busca"} initialEventId={initialEventId} />;
}
