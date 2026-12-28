import type { Item } from "./conversation";

/**
 * What stays when the admin moves between the admin pages and the review queue: they have different layouts, so React
 * mounts Mira again. Only in the memory of this tab: a reload or the sign-out, which loads the page again, ends it.
 */
export type Conversation = { items: Item[]; thinking: boolean };

let conversation: Conversation = { items: [], thinking: false };
const listeners = new Set<() => void>();

export const readConversation = () => conversation;
export function changeConversation(change: Partial<Conversation>) {
  conversation = { ...conversation, ...change };
  listeners.forEach(listener => listener());
}
export function watchConversation(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** A reload in the middle of a plan leaves it open on the server. True once per page load, when Mira first opens. */
let asksForPlan = true;
export function shouldAskForPlan(): boolean {
  const first = asksForPlan;
  asksForPlan = false;
  return first;
}

/** Sent to the page after a confirmed action, so that the review queue updates like after its own buttons. */
export const DECIDED_EVENT = "assistant-decided";
export type DecidedEvent = CustomEvent<{ validatedEventIds?: string[] }>;
