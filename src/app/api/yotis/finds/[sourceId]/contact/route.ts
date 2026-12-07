import { checkContact, saveContact } from "@/lib/yotis/contact";
import { logEvent } from "@/lib/yotis/events";
import { guardFind, type FindCtx } from "@/lib/yotis/guard";
import { json, readJson } from "@/lib/yotis/http";
import { ContactInput, describeIssue } from "@/lib/yotis/schema";
import { adminClient } from "@/lib/supabase/admin";

const EP = "PUT /finds/contact";

/**
 * The seller's number, a ready WhatsApp draft and/or the pickup address for this find, shown to
 * the roommates as WhatsApp, call and navigate buttons. Any may be empty; all empty clears it. Replaces what was there.
 * Kept 14 days at most, and deleted when the find leaves the board.
 */
export async function PUT(req: Request, ctx: FindCtx) {
  const g = await guardFind(req, ctx, EP);
  if (g instanceof Response) return g;
  const body = await readJson(req);
  if (!body.ok) {
    await logEvent(EP, g.id, "rejected", body.status === 413 ? "too_large" : "bad_json");
    return json({ error: body.status === 413 ? "too_large" : "bad_json" }, body.status);
  }
  const parsed = ContactInput.safeParse(body.value);
  if (!parsed.success) {
    const d = describeIssue(parsed.error);
    await logEvent(EP, g.id, "rejected", d.reason);
    return json({ error: "invalid", field: d.field, message: d.message }, 400);
  }
  const cc = checkContact(parsed.data, "");
  if (!cc.ok) {
    await logEvent(EP, g.id, "rejected", cc.error === "private_data" ? `private_data:${cc.field}:${cc.kind}` : `invalid:${cc.field}`);
    return json({ error: cc.error, field: cc.field, ...(cc.kind ? { kind: cc.kind } : {}), ...(cc.message ? { message: cc.message } : {}) }, 400);
  }
  const r = await saveContact(adminClient(), g.id, { phone: cc.phone, message: cc.message, address: cc.address });
  if (r.outcome === "error") {
    await logEvent(EP, g.id, "rejected", `db:${r.code}`);
    return json({ error: "rejected", code: r.code }, 400);
  }
  if (r.outcome !== "ok") {
    await logEvent(EP, g.id, "rejected", r.outcome);
    return json({ error: r.outcome }, r.outcome === "not_found" ? 404 : 409);
  }
  await logEvent(EP, g.id, "ok", `phone:${cc.phone ? "yes" : "no"},message:${cc.message ? "yes" : "no"},address:${cc.address ? "yes" : "no"}`);
  return json({ outcome: cc.phone || cc.message || cc.address ? "ok" : "cleared", source_id: g.id, has_phone: !!cc.phone, has_message: !!cc.message, has_address: !!cc.address });
}

export async function DELETE(req: Request, ctx: FindCtx) {
  const g = await guardFind(req, ctx, "DELETE /finds/contact");
  if (g instanceof Response) return g;
  const r = await saveContact(adminClient(), g.id, null);
  if (r.outcome === "error") return json({ error: "rejected", code: r.code }, 400);
  await logEvent("DELETE /finds/contact", g.id, "ok");
  return json({ outcome: "cleared", source_id: g.id });
}
