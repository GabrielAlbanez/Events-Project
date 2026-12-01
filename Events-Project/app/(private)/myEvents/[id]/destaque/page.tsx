import type { Metadata } from "next";
import PromoteEventPanel from "@/components/MyComponents/promotions/PromoteEventPanel";

export const metadata: Metadata = { title: "Destacar evento" };

export default async function PromoteEventPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <PromoteEventPanel eventId={params.id} />;
}
