import "server-only";
import { adminClient } from "@/lib/supabase/admin";

export type Outcome = "ok" | "ignored_stale" | "rejected";

/** Records what happened to a YOTIS call. Takes a reason string, never a request body. */
export async function logEvent(endpoint: string, sourceId: string | null, outcome: Outcome, reason?: string) {
  try {
    await adminClient().from("yotis_events").insert({ endpoint, source_id: sourceId, outcome, reason: reason?.slice(0, 200) ?? null });
  } catch {
    // logging never breaks the call
  }
}
