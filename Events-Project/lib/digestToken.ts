import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * One-click unsubscribe token for the weekend digest: `userId.signature`, HMAC-SHA256 with NEXTAUTH_SECRET
 * (the same server secret and pattern as the OAuth state in lib/ticketSecurity.ts, under its own domain prefix,
 * so a token from one feature never validates in the other). It has no expiry: old e-mails must keep working.
 */
type Env = Record<string, string | undefined>;

const DOMAIN = "eventmap-digest-unsub-v1:";

function secretOf(env: Env): string | null {
  const secret = env.NEXTAUTH_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

const signature = (userId: string, secret: string) => createHmac("sha256", secret).update(DOMAIN + userId).digest("base64url");

/** Null when the server secret is missing: the caller then skips the e-mail instead of sending a dead link. */
export function signDigestToken(userId: string, env: Env = process.env): string | null {
  const secret = secretOf(env);
  return secret && userId ? `${userId}.${signature(userId, secret)}` : null;
}

/** Returns the userId of a valid token, or null. Constant-time comparison. */
export function verifyDigestToken(token: unknown, env: Env = process.env): string | null {
  if (typeof token !== "string" || token.length > 300) return null;
  const secret = secretOf(env);
  const dot = token.lastIndexOf(".");
  if (!secret || dot <= 0) return null;
  const userId = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(signature(userId, secret));
  return given.length === expected.length && timingSafeEqual(given, expected) ? userId : null;
}
