import EventChatHub from "@/components/MyComponents/EventChatHub";

export default async function EventChatPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <EventChatHub eventId={params.id} />;
}
