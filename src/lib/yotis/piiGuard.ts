// Private-data guard (CLAUDE.md foundation 3). Rejects a payload carrying contact details or an
// exact address. It refuses; it never rewrites. Don't loosen a pattern to let data through.

export type PiiKind = "phone" | "chat_link" | "street" | "email";
export type PiiHit = { field: string; kind: PiiKind };

const CHAT_LINK = /(?:wa\.me|whatsapp\.com|t\.me\/|telegram\.me|m\.me\/|messenger\.com|facebook\.com\/messages|fb\.com\/messages)/i;
// Invisible marks a copied number can carry (zero-width, bidi marks/isolates, BOM): removed before
// scanning so "054\u200F-1234567" is still a phone number.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
// Phones are found as DIGIT RUNS, not by spelling: digit groups joined across any separator
// (space . - – — / parentheses), then an Israeli phone shape with only digit boundaries. Whatever
// glues to the number ("טל.054…", "tel054…", "WA054…") or splits it ("03-61-23-456", "054–123–4567",
// "054/1234567") can't hide it. Refusing a borderline find costs YOTIS a rephrase; a leaked number
// can't be taken back — so this errs toward refusing (round 3 redesign).
const SEPS = "\\s.\\-\u2010-\u2015\u2212/()";
const JOIN = new RegExp(`(\\d)[${SEPS}]+(?=[\\d+])`, "g");
const PHONE = /(?<!\d)(?:\+?972|00972|0)(?:5\d|7\d|[2-489])\d{7}(?!\d)/;
// Only UNAMBIGUOUS dates and times are blanked first (valid day/month, a 19xx/20xx year, not running
// on into more digits; H:MM), so "פורסם 02.12.2024 3 כיסאות" isn't read as 021220243. "03-12-26"
// (2-digit year) is not blanked: it is the same shape as a landline written in pairs.
const DATES = /(?<!\d)(?:0?[1-9]|[12]\d|3[01])([./-])(?:0?[1-9]|1[0-2])\1(?:19|20)\d{2}(?![./\-]?\d)|(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)/g;

export function hasPhone(text: string): boolean {
  return PHONE.test(text.replace(DATES, " ").replace(JOIN, "$1"));
}

const PATTERNS: [PiiKind, RegExp][] = [
  // "רחוב בן יהודה 12", "רח׳ דיזנגוף 100", "שד' רוטשילד 5", "רח’ הרצל 12" (iOS apostrophe), "ברחוב הרצל 3"
  ["street", /(?:רחוב|רח['׳’`]|שד['׳’`]|שדרות|שד\.)\s*[^\d\n]{2,30}?\s\d{1,4}(?!\d)/],
  ["street", /\b\d{1,4}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd)\b/],
  ["email", /\S+@\S+\.\S+/],
];

const CHAT_HOSTS = /(^|\.)(wa\.me|whatsapp\.com|t\.me|telegram\.me|m\.me|messenger\.com)$/i;
const NOT_SCANNED = new Set(["listing_url", "yotis_updated_at", "listed_at", "last_seen_live_at", "pickup_deadline", "photos"]);

export function scanText(field: string, value: string): PiiHit | null {
  const text = value.replace(INVISIBLE, "");
  if (CHAT_LINK.test(text)) return { field, kind: "chat_link" };
  if (hasPhone(text)) return { field, kind: "phone" };
  for (const [kind, re] of PATTERNS) if (re.test(text)) return { field, kind };
  return null;
}

/** Scans every string field of a find (or a need). Returns the first hit, or null. */
export function findPii(input: Record<string, unknown>, prefix = ""): PiiHit | null {
  for (const [k, v] of Object.entries(input)) {
    const field = prefix + k;
    if (k === "listing_url" && typeof v === "string") {
      try {
        const u = new URL(v);
        const fbMessages = /(^|\.)(facebook|fb)\.com$/i.test(u.hostname) && /^\/messages(\/|$)/i.test(u.pathname);
        if (CHAT_HOSTS.test(u.hostname) || fbMessages) return { field, kind: "chat_link" };
      } catch {
        /* schema already refuses a bad URL */
      }
      continue;
    }
    if (NOT_SCANNED.has(k)) continue;
    if (typeof v === "string") {
      const hit = scanText(field, v);
      if (hit) return hit;
    }
  }
  return null;
}
