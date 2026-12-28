import type { ReactNode } from "react";
import { AssistantSlot } from "@/components/MyComponents/assistant/AssistantSlot";

export default function AdminRoutesLayout({ children }: { children: ReactNode }) {
  return <>{children}<AssistantSlot /></>;
}
