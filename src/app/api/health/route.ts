import { timingSafeEqual, createHash } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";

// Daily Vercel cron: one cheap read so the free Supabase project never pauses, and the purge of
// expired seller contacts. No data returned.
const d = (s: string) => createHash("sha256").update(s).digest();
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = req.headers.get("authorization") ?? "";
  if (secret.length < 16 || !timingSafeEqual(d(got), d(`Bearer ${secret}`))) return Response.json({ ok: false }, { status: 401, headers: { "cache-control": "no-store" } });
  const sb = adminClient();
  const { error } = await sb.from("finds").select("source_id", { count: "exact", head: true });
  // seller numbers older than 14 days are already unreadable (RLS); this deletes them
  const purge = await sb.rpc("purge_expired_contacts");
  if (purge.error) return Response.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  return Response.json({ ok: !error }, { status: error ? 503 : 200, headers: { "cache-control": "no-store" } });
}
