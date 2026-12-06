import { isYotis } from "@/lib/yotis/auth";
import { logEvent } from "@/lib/yotis/events";
import { json, readJson } from "@/lib/yotis/http";
import { importPhotos } from "@/lib/yotis/photos";
import { findPii } from "@/lib/yotis/piiGuard";
import { At, FindInput, SourceId, describeIssue } from "@/lib/yotis/schema";
import { adminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ sourceId: string }> };

async function guard(req: Request, ctx: Ctx, endpoint: string): Promise<{ id: string } | Response> {
  if (!isYotis(req)) {
    await logEvent(endpoint, null, "rejected", "bad_key");
    return json({ error: "unauthorized" }, 401);
  }
  const id = SourceId.safeParse((await ctx.params).sourceId);
  if (!id.success) {
    await logEvent(endpoint, null, "rejected", "bad_source_id");
    return json({ error: "invalid", field: "source_id" }, 400);
  }
  return { id: id.data };
}

export async function PUT(req: Request, ctx: Ctx) {
  const g = await guard(req, ctx, "PUT /finds");
  if (g instanceof Response) return g;
  const body = await readJson(req);
  if (!body.ok) {
    await logEvent("PUT /finds", g.id, "rejected", body.status === 413 ? "too_large" : "bad_json");
    return json({ error: body.status === 413 ? "too_large" : "bad_json" }, body.status);
  }
  const parsed = FindInput.safeParse(body.value);
  if (!parsed.success) {
    const d = describeIssue(parsed.error);
    await logEvent("PUT /finds", g.id, "rejected", d.reason);
    return json({ error: "invalid", field: d.field, message: d.message }, 400);
  }
  const { photos, ...find } = parsed.data;
  const pii = findPii(find);
  if (pii) {
    await logEvent("PUT /finds", g.id, "rejected", `private_data:${pii.field}:${pii.kind}`);
    return json({ error: "private_data", field: pii.field, kind: pii.kind }, 400);
  }
  const sb = adminClient();
  const { data: outcome, error } = await sb.rpc("yotis_upsert_find", { p: { ...find, source_id: g.id } });
  if (error) {
    await logEvent("PUT /finds", g.id, "rejected", `db:${error.code}`);
    return json({ error: "rejected", code: error.code }, 400);
  }
  let photos_saved = 0;
  let warnings: string[] = [];
  if (outcome === "ok" && photos) ({ saved: photos_saved, warnings } = await importPhotos(sb, g.id, photos, find.yotis_updated_at));
  await logEvent("PUT /finds", g.id, outcome as "ok" | "ignored_stale", warnings.length ? `photos:${warnings.join(",")}` : undefined);
  return json({ outcome, source_id: g.id, photos_saved, warnings });
}

export async function GET(req: Request, ctx: Ctx) {
  const g = await guard(req, ctx, "GET /finds");
  if (g instanceof Response) return g;
  const { data } = await adminClient().from("finds").select("*, find_photos(position, origin)").eq("source_id", g.id).maybeSingle();
  return data ? json(data) : json({ error: "not_found" }, 404);
}

export async function DELETE(req: Request, ctx: Ctx) {
  const g = await guard(req, ctx, "DELETE /finds");
  if (g instanceof Response) return g;
  // YOTIS may send ?at=<its yotis_updated_at> so hide/show ordering follows its own clock.
  const atRaw = new URL(req.url).searchParams.get("at");
  if (atRaw !== null && !At.safeParse(atRaw).success) {
    await logEvent("DELETE /finds", g.id, "rejected", "bad_at");
    return json({ error: "invalid", field: "at", message: "at must be an ISO date-time with an offset, like yotis_updated_at (encode + as %2B)" }, 400);
  }
  const at = atRaw !== null ? new Date(atRaw).toISOString() : new Date().toISOString();
  const { data, error } = await adminClient().rpc("yotis_hide_find", { p_source_id: g.id, p_at: at });
  if (error) return json({ error: "rejected", code: error.code }, 400);
  await logEvent("DELETE /finds", g.id, data === "ok" ? "ok" : data === "not_found" ? "rejected" : "ignored_stale", data === "not_found" ? "not_found" : undefined);
  return data === "not_found" ? json({ error: "not_found" }, 404) : json({ outcome: data, source_id: g.id });
}
