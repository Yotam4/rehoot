import { logEvent } from "@/lib/yotis/events";
import { guardFind, type FindCtx } from "@/lib/yotis/guard";
import { json, readJson } from "@/lib/yotis/http";
import { findPii } from "@/lib/yotis/piiGuard";
import { OutreachInput, describeIssue } from "@/lib/yotis/schema";
import { adminClient } from "@/lib/supabase/admin";

const EP = "POST /finds/outreach";
const FUTURE_SLACK_MS = 5 * 60_000;
const MAX_AGE_MS = 7 * 86_400_000;

type Result = { outcome: "ok" | "duplicate" | "not_found"; claim?: "yotis" | "member" | "free" | "not_active" };

/**
 * YOTIS messaged the seller of this find on the owner's behalf. Records channel + time only, and
 * claims the find for YOTIS when nobody holds it (a roommate's claim is kept). Never marks the
 * item available. Send it only after the message really went out.
 */
export async function POST(req: Request, ctx: FindCtx) {
  const g = await guardFind(req, ctx, EP);
  if (g instanceof Response) return g;
  const body = await readJson(req);
  if (!body.ok) {
    await logEvent(EP, g.id, "rejected", body.status === 413 ? "too_large" : "bad_json");
    return json({ error: body.status === 413 ? "too_large" : "bad_json" }, body.status);
  }
  const parsed = OutreachInput.safeParse(body.value);
  if (!parsed.success) {
    const d = describeIssue(parsed.error);
    await logEvent(EP, g.id, "rejected", d.reason);
    return json({ error: "invalid", field: d.field, message: d.message }, 400);
  }
  const pii = findPii(parsed.data);
  if (pii) {
    await logEvent(EP, g.id, "rejected", `private_data:${pii.field}:${pii.kind}`);
    return json({ error: "private_data", field: pii.field, kind: pii.kind }, 400);
  }
  const { channel, sent_at, idempotency_key } = parsed.data;
  const sent = new Date(sent_at).getTime();
  const now = Date.now();
  if (sent > now + FUTURE_SLACK_MS || sent < now - MAX_AGE_MS) {
    await logEvent(EP, g.id, "rejected", "sent_at_out_of_range");
    return json({ error: "invalid", field: "sent_at", message: "sent_at must be within the last 7 days and not in the future" }, 400);
  }

  const { data, error } = await adminClient().rpc("yotis_record_outreach", {
    p_source_id: g.id,
    p_channel: channel,
    p_sent_at: new Date(sent).toISOString(),
    p_key: idempotency_key,
  });
  if (error) {
    const known: Record<string, [string, number]> = { yotis_revoked: ["yotis_revoked", 403], key_reused: ["key_reused", 409] };
    const [code, status] = known[error.message] ?? ["rejected", 400];
    await logEvent(EP, g.id, "rejected", code === "rejected" ? `db:${error.code}` : code);
    return json({ error: code, ...(code === "rejected" ? { code: error.code } : {}) }, status);
  }
  const r = data as Result;
  if (r.outcome === "not_found") {
    await logEvent(EP, g.id, "rejected", "not_found");
    return json({ error: "not_found" }, 404);
  }
  await logEvent(EP, g.id, "ok", `${r.outcome}:${r.claim}:${channel}`);
  return json({ outcome: r.outcome, source_id: g.id, claim: r.claim });
}
