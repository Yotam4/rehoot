import { isYotis } from "@/lib/yotis/auth";
import { logEvent } from "@/lib/yotis/events";
import { json, readJson } from "@/lib/yotis/http";
import { findPii } from "@/lib/yotis/piiGuard";
import { NeedsInput, describeIssue } from "@/lib/yotis/schema";
import { adminClient } from "@/lib/supabase/admin";


/** Replaces the whole checklist snapshot (from Notion "מלאי וציוד לדירה", never הערות). */
export async function PUT(req: Request) {
  if (!isYotis(req)) {
    await logEvent("PUT /needs", null, "rejected", "bad_key");
    return json({ error: "unauthorized" }, 401);
  }
  const body = await readJson(req);
  if (!body.ok) return json({ error: body.status === 413 ? "too_large" : "bad_json" }, body.status);
  const parsed = NeedsInput.safeParse(body.value);
  if (!parsed.success) {
    const d = describeIssue(parsed.error);
    await logEvent("PUT /needs", null, "rejected", d.reason);
    return json({ error: "invalid", field: d.field, message: d.message }, 400);
  }
  for (const [i, n] of parsed.data.needs.entries()) {
    const pii = findPii(n, `needs.${i}.`);
    if (pii) {
      await logEvent("PUT /needs", null, "rejected", `private_data:${pii.field}:${pii.kind}`);
      return json({ error: "private_data", field: pii.field, kind: pii.kind }, 400);
    }
  }
  const keys = new Set(parsed.data.needs.map((n) => n.key));
  if (keys.size !== parsed.data.needs.length) return json({ error: "invalid", field: "needs.key", message: "duplicate key" }, 400);
  const { data, error } = await adminClient().rpc("yotis_replace_needs", { p: parsed.data.needs });
  if (error) {
    await logEvent("PUT /needs", null, "rejected", `db:${error.code}`);
    return json({ error: "rejected", code: error.code }, 400);
  }
  await logEvent("PUT /needs", null, "ok");
  return json({ outcome: "ok", count: data });
}
