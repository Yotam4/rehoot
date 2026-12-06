import "server-only";

const NO_STORE = { "cache-control": "no-store" };
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });

export const MAX_BODY = 8 * 1024 * 1024;

/** Reads a JSON body with a size cap. Never logs or returns the body. */
export async function readJson(req: Request): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return { ok: false, status: 413 };
  const buf = await req.arrayBuffer();
  if (buf.byteLength > MAX_BODY) return { ok: false, status: 413 };
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { ok: false, status: 400 };
  }
}
