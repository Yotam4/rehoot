import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Photo URLs are signed by the SERVER (service role), never by a member's client: members have no
// storage policy, so the one read gate is the member's RLS read of find_photos (on-board finds only).
// Call this only with paths that read returned.
//
// A URL is reused while it has more than REUSE_MIN_LEFT_S to live, so a board refresh (every pulse)
// keeps the same <img src> and the browser cache holds — re-signing changed the token every time.
export const SIGN_SECONDS = 60 * 60;
export const REUSE_MIN_LEFT_S = 30 * 60;
const MAX_ENTRIES = 2000;

type Entry = { url: string; expires: number };
const cache = new Map<string, Entry>();

export async function signPhotoUrls(sb: SupabaseClient, paths: string[], now = Date.now()): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const missing: string[] = [];
  for (const p of new Set(paths)) {
    const hit = cache.get(p);
    if (hit && hit.expires - now > REUSE_MIN_LEFT_S * 1000) out.set(p, hit.url);
    else missing.push(p);
  }
  if (missing.length) {
    const { data } = await sb.storage.from("photos").createSignedUrls(missing, SIGN_SECONDS);
    if (cache.size > MAX_ENTRIES) cache.clear();
    for (const s of data ?? []) {
      if (!s.signedUrl || !s.path || s.error) continue;
      cache.set(s.path, { url: s.signedUrl, expires: now + SIGN_SECONDS * 1000 });
      out.set(s.path, s.signedUrl);
    }
  }
  return out;
}

/** Test seam. */
export function clearSignedUrlCache() {
  cache.clear();
}
