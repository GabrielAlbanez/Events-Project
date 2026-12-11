export type EventChatAuthorRole = "organizer" | "team";
export interface EventChatMessage {
  id: number;
  clientId: string;
  text: string;
  createdAt: string;
  /** `role` marks the event organizer or a community team member (event chat only). */
  author: { id: string; name: string; image: string | null; role?: EventChatAuthorRole };
  own: boolean;
  image?: { url: string };
}
export interface EventChatHistory {
  /** `image` is the event cover (event chat); `partnerImage` is the other person's photo (private chat). */
  event: { id: string; name: string; image?: string | null; partnerId?: string; partnerImage?: string | null };
  messages: EventChatMessage[];
  nextBefore: number | null;
  hasMore: boolean;
  partnerReceipt?: { deliveredThrough: number; readThrough: number; typingUntil: number };
}
export interface EventChatSendResult { message: EventChatMessage; duplicate: boolean }
