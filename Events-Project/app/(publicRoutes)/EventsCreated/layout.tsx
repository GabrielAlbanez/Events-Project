import type { ReactNode } from "react";
import { AssistantSlot } from "@/components/MyComponents/assistant/AssistantSlot";

/** This address is the public agenda and, for an admin, the review queue. Only the admin gets the assistant. */
export default function AgendaLayout({ children }: { children: ReactNode }) {
  return <>{children}<AssistantSlot /></>;
}
