import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { canonicalSourceUrl, isPublicSourceAddress } from "../aiEvents/provider";

/**
 * Reads the cover of an imported event for the AI review. HTTPS only, curated ticketing hosts (or the
 * event's own source host), public addresses only with the checked address pinned, bounded size and time.
 * Any failure returns null.
 */
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 2;

/** Curated hosts, or exactly the host of the source page. Throws otherwise. */
export function allowedImageUrl(value: string, sourceUrl: string): string {
  try { return canonicalSourceUrl(value); }
  catch (error) {
    const url = canonicalSourceUrl(value, { anyHost: true });
    if (new URL(url).hostname !== new URL(sourceUrl).hostname) throw error;
    return url;
  }
}

export function imageMime(bytes: Buffer): string | null {
  if (bytes.length >= 8 && bytes.readUInt32BE(0) === 0x89504e47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

async function readOnce(target: string, deadline: number): Promise<{ bytes: Buffer } | { location: string }> {
  const url = new URL(target);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    lookup(url.hostname, { all: true, verbatim: true }),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), Math.max(1, deadline - Date.now())); }),
  ]).finally(() => clearTimeout(timer));
  if (!addresses.length || addresses.some(item => !isPublicSourceAddress(item.address))) throw new Error("address");
  const chosen = addresses[0];
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => outgoing.destroy(new Error("timeout")), Math.max(1, deadline - Date.now()));
    const fail = (error: Error) => { clearTimeout(timeout); reject(error); };
    const outgoing = request(url, {
      method: "GET", family: chosen.family,
      // Pin the validated DNS address while preserving TLS hostname validation.
      lookup: (_host, _options, callback) => callback(null, chosen.address, chosen.family),
      headers: { Accept: "image/webp,image/png,image/jpeg", "User-Agent": "EventMap/1.0 (event source verification)" },
    }, response => {
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        response.resume();
        clearTimeout(timeout);
        resolve({ location: response.headers.location });
        return;
      }
      if (status !== 200 || !/^image\/(?:png|jpe?g|webp)(?:;|$)/i.test(response.headers["content-type"] ?? "")) {
        outgoing.destroy(new Error("response"));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BYTES) { outgoing.destroy(new Error("size")); return; }
        chunks.push(chunk);
      });
      response.once("end", () => { clearTimeout(timeout); resolve({ bytes: Buffer.concat(chunks) }); });
      response.once("error", fail);
    });
    outgoing.once("error", fail);
    outgoing.once("close", () => fail(new Error("closed")));
    outgoing.end();
  });
}

export async function readRemoteImage(imageUrl: string, sourceUrl: string, timeoutMs = 8000): Promise<Buffer | null> {
  const deadline = Date.now() + timeoutMs;
  try {
    let current = allowedImageUrl(imageUrl, sourceUrl);
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      const result = await readOnce(current, deadline);
      if ("bytes" in result) return imageMime(result.bytes) ? result.bytes : null;
      current = allowedImageUrl(new URL(result.location, current).toString(), sourceUrl);
    }
  } catch { /* The review reports the cover as unreadable. */ }
  return null;
}
