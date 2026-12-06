import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The ONLY module that reads the service role key (CLAUDE.md hard rule).
let client: SupabaseClient | null = null;
export function adminClient(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("supabase_admin_not_configured");
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}
