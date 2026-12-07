import "server-only";
import { isYotis } from "./auth";
import { logEvent } from "./events";
import { json } from "./http";
import { SourceId } from "./schema";

export type FindCtx = { params: Promise<{ sourceId: string }> };

/** The key check + source_id check every /finds/{sourceId} handler starts with. */
export async function guardFind(req: Request, ctx: FindCtx, endpoint: string): Promise<{ id: string } | Response> {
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
