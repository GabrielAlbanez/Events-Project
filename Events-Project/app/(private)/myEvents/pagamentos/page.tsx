import type { Metadata } from "next";
import PaymentsPanel from "@/components/MyComponents/tickets/PaymentsPanel";

export const metadata: Metadata = { title: "Pagamentos" };
export const dynamic = "force-dynamic";

export default async function PaymentsPage(props: { searchParams: Promise<{ status?: string | string[] }> }) {
  const searchParams = await props.searchParams;
  const status = typeof searchParams.status === "string" ? searchParams.status : undefined;
  return <PaymentsPanel connectStatus={status} />;
}
