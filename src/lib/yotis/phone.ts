// The one place a seller phone is accepted: the `contact.phone` field (owner decision 2026-12-07).
// Every other field still goes through the PII guard, which refuses phones.

const INVISIBLE = /[​-‏‪-‮⁠-⁩﻿]/g;
const toAscii = (t: string) => t.replace(/[٠-٩۰-۹０-９]/g, (c) => String((c.charCodeAt(0) & 0xf) % 10));
// the same Israeli shapes the guard refuses elsewhere: mobile / VoIP 10 digits, landline 9
const IL = /^0(5\d|7\d|[2-489])\d{7}$/;

/**
 * An Israeli number in any common spelling ("054-123-4567", "+972 54 1234567", "00972541234567",
 * "+972 (0)54…") → "+972541234567". Anything else (a foreign number, letters, too short) → null.
 */
export function normalizeIlPhone(raw: string): string | null {
  let s = toAscii(raw.replace(INVISIBLE, "")).trim();
  if (!/^[+\d\s\-.()־‐-―]+$/.test(s)) return null;
  s = s.replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
  if (s.startsWith("+972")) s = "0" + s.slice(4);
  else if (s.startsWith("00972")) s = "0" + s.slice(5);
  else if (s.startsWith("972") && s.length >= 11) s = "0" + s.slice(3);
  s = s.replace(/^00(?=[1-9])/, "0"); // "+972 0 54…" written out
  if (s.includes("+")) return null;
  return IL.test(s) ? "+972" + s.slice(1) : null;
}
