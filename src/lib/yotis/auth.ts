import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Bearer check for YOTIS. Constant-time; an unset key means nobody gets in. */
export function isYotis(req: Request, key = process.env.YOTIS_API_KEY ?? ""): boolean {
  if (key.length < 16) return false;
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer (.+)$/.exec(header);
  if (!m) return false;
  return timingSafeEqual(digest(m[1]), digest(key));
}
