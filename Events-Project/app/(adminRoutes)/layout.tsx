import { headers } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { AssistantLauncher } from "@/components/MyComponents/assistant/AssistantLauncher";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { assistantEnabled } from "@/lib/assistant/chat";

/** The assistant button, only for a real admin and only while the switch is on. It never redirects: each page keeps its own rule. */
async function Assistant() {
  // Read before anything else: with the switch off, the admin pages do no extra work.
  if (!assistantEnabled()) return null;
  await headers();
  try {
    const user = await getAuthenticatedUser(undefined, { allowImpersonation: false });
    return user?.role === "ADMIN" ? <AssistantLauncher /> : null;
  } catch {
    // The page must open even when the database does not answer here.
    console.error("Assistant: access not checked, button hidden.");
    return null;
  }
}

export default function AdminRoutesLayout({ children }: { children: ReactNode }) {
  return <>
    {children}
    <Suspense fallback={null}><Assistant /></Suspense>
  </>;
}
