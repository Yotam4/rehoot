import { timingSafeEqual, createHash } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";

// Daily Vercel cron: one cheap read so the free Supabase project never pauses. No data returned.
const d = (s: string) => createHash("sha256").update(s).digest();
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = req.headers.get("authorization") ?? "";
  if (secret.length < 16 || !timingSafeEqual(d(got), d(`Bearer ${secret}`))) return Response.json({ ok: false }, { status: 401, headers: { "cache-control": "no-store" } });
  const { error } = await adminClient().from("finds").select("source_id", { count: "exact", head: true });
  return Response.json({ ok: !error }, { status: error ? 503 : 200, headers: { "cache-control": "no-store" } });
}
