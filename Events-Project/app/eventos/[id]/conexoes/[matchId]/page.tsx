import PartyConversation from "@/components/MyComponents/PartyConversation";
export default async function PartyConversationPage(props: { params: Promise<{ id: string; matchId: string }> }) {
  const params = await props.params;
  return <PartyConversation eventId={params.id} matchId={params.matchId} />;
}
