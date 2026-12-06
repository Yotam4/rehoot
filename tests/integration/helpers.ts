import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Local stack only. Keys come from `supabase status`, held in memory, never printed.
type Env = { url: string; anon: string; service: string };
let env: Env | null = null;
function local(): Env {
  if (env) return env;
  const raw = execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString();
  const s = JSON.parse(raw.slice(raw.indexOf("{")));
  if (!String(s.API_URL).startsWith("http://127.0.0.1")) throw new Error("integration tests run only against the local stack");
  env = { url: s.API_URL, anon: s.ANON_KEY, service: s.SERVICE_ROLE_KEY };
  return env;
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
/** Points the app's server modules (adminClient, routes) at the local stack. */
export function setLocalEnv(yotisKey = "test-yotis-key-0123456789abcdef") {
  process.env.NEXT_PUBLIC_SUPABASE_URL = local().url;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = local().anon;
  process.env.SUPABASE_SERVICE_ROLE_KEY = local().service;
  process.env.YOTIS_API_KEY = yotisKey;
  process.env.PHOTO_FETCH_ALLOWLIST = "cdn.agora.co.il";
  return yotisKey;
}
export const localUrl = () => local().url;
export const localAnonKey = () => local().anon;

export const admin = (): SupabaseClient => createClient(local().url, local().service, opts);
export const anonVisitor = (): SupabaseClient => createClient(local().url, local().anon, opts);

export async function anonUser(): Promise<SupabaseClient> {
  const c = anonVisitor();
  const { error } = await c.auth.signInAnonymously();
  if (error) throw error;
  return c;
}

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Inserts an invite row directly (service path) and returns its plain token. */
export async function makeInvite(o: { memberId?: string; owner?: boolean; expiresInSec?: number } = {}) {
  const token = randomBytes(24).toString("hex");
  const { error } = await admin().from("invites").insert({
    token_hash: hashToken(token),
    member_id: o.memberId ?? null,
    is_owner_invite: o.owner ?? false,
    expires_at: new Date(Date.now() + (o.expiresInSec ?? 3600) * 1000).toISOString(),
  });
  if (error) throw error;
  return token;
}

export type Member = { client: SupabaseClient; memberId: string; userId: string };

/** A real roommate: an anonymous user who redeems a fresh invite. */
export async function memberClient(name: string, o: { owner?: boolean } = {}): Promise<Member> {
  const token = await makeInvite({ owner: o.owner });
  const client = await anonUser();
  const { data, error } = await client.rpc("redeem_invite", { p_token: token, p_display_name: name });
  if (error) throw error;
  const { data: u } = await client.auth.getUser();
  return { client, memberId: data as string, userId: u.user!.id };
}

export async function resetDb() {
  const { error } = await admin().rpc("test_truncate");
  if (error) throw error;
}

let seq = 0;
/** A minimal valid find, written with the service client (YOTIS's writer comes in Task 5). */
export async function insertFind(over: Record<string, unknown> = {}) {
  const row = {
    source_id: `t-${Date.now()}-${seq++}`,
    title: "שידה לבנה (דוגמה)",
    category: "bedrooms",
    listing_url: "https://www.agora.co.il/toGet.asp?id=1",
    source_site: "agora",
    yotis_updated_at: new Date().toISOString(),
    ...over,
  };
  const { error } = await admin().from("finds").insert(row);
  if (error) throw error;
  return row.source_id as string;
}
