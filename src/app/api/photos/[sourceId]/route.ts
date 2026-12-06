import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";
import { MAX_BYTES, removeUnreferenced, storeWebp, toWebp } from "@/lib/yotis/photos";
import { SourceId } from "@/lib/yotis/schema";

const json = (b: unknown, s = 200) => Response.json(b, { status: s, headers: { "cache-control": "no-store" } });

/** A roommate adds their own photo of a find (e.g. after seeing it). Max 4 per find. */
export async function POST(req: Request, ctx: { params: Promise<{ sourceId: string }> }) {
  const id = SourceId.safeParse((await ctx.params).sourceId);
  if (!id.success) return json({ error: "invalid" }, 400);
  const me = await sessionClient();
  const { data: memberId } = await me.rpc("current_member_id");
  if (!memberId) return json({ error: "not_member" }, 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) return json({ error: "too_large" }, 413);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return json({ error: "no_file" }, 400);
  if (file.size > MAX_BYTES) return json({ error: "too_large" }, 413);
  let webp: Buffer;
  try {
    webp = await toWebp(Buffer.from(await file.arrayBuffer()));
  } catch {
    return json({ error: "not_an_image" }, 400);
  }
  const sb = adminClient();
  const path = await storeWebp(sb, `${id.data}/m`, webp);
  if (!path) return json({ error: "upload_failed" }, 502);
  const { error } = await sb.rpc("photos_add_member", { p_source_id: id.data, p_path: path, p_member: memberId });
  if (error) {
    await removeUnreferenced(sb, [path]); // the same image may already be on this find
    if (error.message === "photos_full") return json({ error: "photos_full" }, 409);
    if (error.message === "not_found") return json({ error: "not_found" }, 404);
    return json({ error: "rejected" }, 400);
  }
  return json({ ok: true });
}
