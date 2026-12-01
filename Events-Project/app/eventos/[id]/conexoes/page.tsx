import PartyConnectionsHub from "@/components/MyComponents/PartyConnectionsHub";
export default async function PartyConnectionsPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <PartyConnectionsHub eventId={params.id} />;
}
