import type { Metadata } from "next";
import PartyConversation from "@/components/MyComponents/PartyConversation";
export const metadata: Metadata = { title: "Conversa" };
export default async function ConversationPage(props: { params: Promise<{ matchId: string }> }) {
  const params = await props.params;
  return <PartyConversation source="inbox" matchId={params.matchId} />;
}
