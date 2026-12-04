import { CommunityRoom } from "@/components/MyComponents/CommunityRooms";

export default async function RoomPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <CommunityRoom roomId={params.id} />;
}
