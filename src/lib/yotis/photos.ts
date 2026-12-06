import "server-only";
import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PhotoInput } from "./schema";

export const MAX_BYTES = 5 * 1024 * 1024;
export const BUCKET = "photos";

export type PhotoWarning = "host_not_allowed" | "redirect_blocked" | "fetch_failed" | "not_image" | "too_large" | "not_an_image" | "upload_failed" | "slots_full" | "superseded";

export function allowlist(raw = process.env.PHOTO_FETCH_ALLOWLIST ?? ""): Set<string> {
  return new Set(raw.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean));
}

type Got = { ok: true; buf: Buffer } | { ok: false; warning: PhotoWarning };

/** Fetch one allowlisted image: exact host match, no redirects, no credentials, 8 s, 5 MB cap. */
export async function fetchImage(url: string, hosts: Set<string>, fetchImpl: typeof fetch = fetch): Promise<Got> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, warning: "host_not_allowed" };
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port || !hosts.has(u.hostname.toLowerCase())) return { ok: false, warning: "host_not_allowed" };
  let res: Response;
  try {
    res = await fetchImpl(u, { redirect: "manual", credentials: "omit", signal: AbortSignal.timeout(8000), headers: { accept: "image/*" } });
  } catch {
    return { ok: false, warning: "fetch_failed" };
  }
  if (res.status >= 300 && res.status < 400) return { ok: false, warning: "redirect_blocked" };
  if (!res.ok || !res.body) return { ok: false, warning: "fetch_failed" };
  if (!(res.headers.get("content-type") ?? "").toLowerCase().startsWith("image/")) return { ok: false, warning: "not_image" };
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return { ok: false, warning: "too_large" };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return { ok: false, warning: "too_large" };
    }
    chunks.push(value);
  }
  return { ok: true, buf: Buffer.concat(chunks) };
}

export function decodeBase64(data: string): Got {
  const clean = data.replace(/^data:[^,]*,/, "");
  if (!/^[A-Za-z0-9+/=\s]*$/.test(clean)) return { ok: false, warning: "not_an_image" };
  const buf = Buffer.from(clean, "base64");
  if (buf.byteLength > MAX_BYTES) return { ok: false, warning: "too_large" };
  return { ok: true, buf };
}

/** Re-encode any accepted image to WebP ≤1200px, metadata stripped. Throws on non-images. */
export async function toWebp(buf: Buffer): Promise<Buffer> {
  return sharp(buf, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();
}

// Every upload gets its own path (content hash + a random part). Only one upload ever writes a path,
// so deleting a path never races another in-flight PUT that sent the same image (review R2 M1).
export const objectPath = (sourceId: string, webp: Buffer) =>
  `${sourceId.replace(/[^A-Za-z0-9._-]/g, "_")}/${createHash("sha256").update(webp).digest("hex").slice(0, 12)}-${randomBytes(4).toString("hex")}.webp`;

export async function storeWebp(sb: SupabaseClient, sourceId: string, webp: Buffer): Promise<string | null> {
  const path = objectPath(sourceId, webp);
  const { error } = await sb.storage.from(BUCKET).upload(path, webp, { contentType: "image/webp", upsert: false });
  return error ? null : path;
}

/**
 * Deletes storage objects that no find_photos row references. Every delete goes through this, as a
 * second guard behind unique paths (objectPath): a path a row still uses is never removed.
 */
export async function removeUnreferenced(sb: SupabaseClient, paths: string[]): Promise<void> {
  const uniq = [...new Set(paths)];
  if (!uniq.length) return;
  const { data, error } = await sb.from("find_photos").select("storage_path").in("storage_path", uniq);
  if (error) return; // unsure → keep the objects; an orphan costs bytes, a wrong delete costs a photo
  const used = new Set((data ?? []).map((r: { storage_path: string }) => r.storage_path));
  const drop = uniq.filter((p) => !used.has(p));
  if (drop.length) await sb.storage.from(BUCKET).remove(drop).catch(() => {});
}

/**
 * Imports YOTIS's photos for one find. Never throws: a photo problem never fails the find.
 */
export async function importPhotos(
  sb: SupabaseClient,
  sourceId: string,
  photos: PhotoInput[],
  at: string,
  o: { hosts?: Set<string>; fetchImpl?: typeof fetch } = {},
): Promise<{ saved: number; warnings: PhotoWarning[] }> {
  const hosts = o.hosts ?? allowlist();
  const warnings: PhotoWarning[] = [];
  const paths: string[] = [];
  const seen = new Set<string>(); // the same image twice in one PUT is stored once
  for (const p of photos) {
    const got = "data" in p ? decodeBase64(p.data) : await fetchImage(p.url, hosts, o.fetchImpl);
    if (!got.ok) {
      warnings.push(got.warning);
      continue;
    }
    let webp: Buffer;
    try {
      webp = await toWebp(got.buf);
    } catch {
      warnings.push("not_an_image");
      continue;
    }
    const hash = createHash("sha256").update(webp).digest("hex");
    if (seen.has(hash)) continue;
    seen.add(hash);
    const path = await storeWebp(sb, sourceId, webp);
    if (path) paths.push(path);
    else warnings.push("upload_failed");
  }
  // photos were sent but none could be used (CDN down, host not allowed…): keep what the find shows.
  // Only an explicit `photos: []` clears them.
  if (photos.length > 0 && paths.length === 0) return { saved: 0, warnings };
  try {
    const { data, error } = await sb.rpc("photos_replace_yotis", { p_source_id: sourceId, p_paths: paths, p_at: at });
    if (error) throw error;
    if (data === null) {
      // a newer PUT's photos are already on the find: ours are unused (our paths are ours alone)
      await removeUnreferenced(sb, paths);
      return { saved: 0, warnings: [...warnings, "superseded"] };
    }
    const dropped = data as string[];
    const kept = paths.filter((p) => !dropped.includes(p)).length;
    if (kept < paths.length) warnings.push("slots_full");
    await removeUnreferenced(sb, dropped);
    return { saved: kept, warnings };
  } catch {
    await removeUnreferenced(sb, paths);
    return { saved: 0, warnings: [...warnings, "upload_failed"] };
  }
}
