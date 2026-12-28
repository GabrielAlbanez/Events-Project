import { headers } from "next/headers";
import { Suspense } from "react";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { assistantEnabled } from "@/lib/assistant/chat";
import { AssistantLauncher } from "./AssistantLauncher";

async function Gate() {
  // Read before anything else: with the switch off, the pages do no extra work.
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

/** The assistant button, only for a real admin and only while the switch is on. It never redirects: each page keeps its own rule. */
export function AssistantSlot() {
  return <Suspense fallback={null}><Gate /></Suspense>;
}
