// Private-data guard (CLAUDE.md foundation 3). Rejects a payload carrying contact details or an
// exact address. It refuses; it never rewrites. Don't loosen a pattern to let data through.

export type PiiKind = "phone" | "chat_link" | "street" | "email";
export type PiiHit = { field: string; kind: PiiKind };

const CHAT_LINK = /(?:wa\.me|whatsapp\.com|t\.me\/|telegram\.me|m\.me\/|messenger\.com|facebook\.com\/messages|fb\.com\/messages)/i;
// Invisible marks a copied number can carry (zero-width, bidi marks/isolates, BOM): removed before
// scanning so "054\u200F-1234567" is still a phone number.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
// D.M.YYYY / DD-MM-YY / DD/MM/YYYY dates and HH:MM times, blanked before scanning: their digits plus
// a following count read like a phone number (review R2 M3). A phone's first group is 2–3 digits
// starting with 0 and never followed by a 1–2 digit group and a 2–4 digit group, so none is lost.
const DATES = /(?<!\d)\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2})(?!\d)|(?<!\d)\d{1,2}:\d{2}(?!\d)/g;

const PATTERNS: [PiiKind, RegExp][] = [
  ["chat_link", CHAT_LINK],
  // 054-1234567 · (054) 123-4567 · 054.123.4567 · 054 - 1234567 · +972 54 123 4567 · 03-6123456
  // (dates and times are blanked out first, see DATES, so "02.12.2024 3 כיסאות" is not a phone)
  ["phone", /(?:(?<![\dA-Za-z])\+?\(?972\)?[\s.\-]*\(?|(?<![\dA-Za-z.])\(?0)(?:5\d|[2-489]|7\d)\)?(?:[\s.\-]*\d){7}(?!\d)/],
  // "רחוב בן יהודה 12", "רח׳ דיזנגוף 100", "שד' רוטשילד 5", "רח’ הרצל 12" (iOS apostrophe), "ברחוב הרצל 3"
  ["street", /(?:רחוב|רח['׳’`]|שד['׳’`]|שדרות|שד\.)\s*[^\d\n]{2,30}?\s\d{1,4}(?!\d)/],
  ["street", /\b\d{1,4}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd)\b/],
  ["email", /\S+@\S+\.\S+/],
];

const CHAT_HOSTS = /(^|\.)(wa\.me|whatsapp\.com|t\.me|telegram\.me|m\.me|messenger\.com)$/i;
const NOT_SCANNED = new Set(["listing_url", "yotis_updated_at", "listed_at", "last_seen_live_at", "pickup_deadline", "photos"]);

export function scanText(field: string, value: string): PiiHit | null {
  const text = value.replace(INVISIBLE, "");
  const noDates = text.replace(DATES, " ");
  for (const [kind, re] of PATTERNS) if (re.test(kind === "phone" ? noDates : text)) return { field, kind };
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
