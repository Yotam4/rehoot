import { z } from "zod";

// THE input boundary for YOTIS (CLAUDE.md foundation 3). Every object is .strict():
// a field we didn't name (address, phone, notes…) is refused, never stored.
const t = (max: number) => z.string().trim().min(1).max(max);
const opt = <T extends z.ZodType>(s: T) => s.nullable().optional();
const https = () => z.url({ protocol: /^https$/ });

/** An instant with an explicit offset — yotis_updated_at, and DELETE ?at=. */
export const At = z.iso.datetime({ offset: true });

/** The Notion checklist's 6 categories: a need is always one of these. */
export const NEED_CATEGORY = ["bedrooms", "living", "kitchen", "utility", "music", "decor"] as const;
/** A find also may be an electric scooter (finds only: the checklist has no scooters; DB check on needs). */
export const CATEGORY = [...NEED_CATEGORY, "scooters"] as const;
export const AREA = ["tel_aviv", "hod_hasharon", "hadera", "other"] as const;
export const CAR_FIT = ["car", "maybe", "van"] as const;
export const NEED_STATUS = ["נדרש", "אופציונלי", "בירור", "הושלם", "הצעה", "לא נדרש"] as const;
export const MAX_PHOTOS = 4;

export const PhotoInput = z.union([
  z.object({ data: z.string().max(7_000_000) }).strict(), // base64, ≤5 MB decoded (checked on decode)
  z.object({ url: https() }).strict(),
]);

/**
 * The seller's number + a ready WhatsApp draft (owner decision 2026-12-07). `phone` is the ONE
 * field where a phone is accepted; it is normalized (`phone.ts`) and stored apart from the find.
 * The draft still goes through the PII guard: no other number, link, address or email in it.
 * `address` (owner decision 2026-12-07) is the ONE field where a street address is accepted, for
 * the navigate button: still no phone, link or email in it.
 */
export const ContactInput = z
  .object({
    phone: opt(z.string().max(30)),
    whatsapp_message: opt(t(600)),
    address: opt(t(160)),
  })
  .strict();
export type ContactInput = z.infer<typeof ContactInput>;

export const FindInput = z
  .object({
    title: t(140),
    price_ils: opt(z.int().min(0)),
    city: opt(t(40)),
    area: z.enum(AREA).default("other"),
    category: z.enum(CATEGORY),
    dimensions: opt(t(60)),
    condition_note: opt(t(200)),
    to_check: opt(t(200)),
    pickup_note: opt(t(120)),
    car_fit: opt(z.enum(CAR_FIT)),
    floor: opt(z.int().min(-3).max(60)),
    elevator: opt(z.boolean()),
    needs_disassembly: opt(z.boolean()),
    condition_score: opt(z.int().min(1).max(10)),
    condition_reason: opt(t(120)),
    worth_score: opt(z.int().min(1).max(10)),
    worth_reason: opt(t(120)),
    est_new_price_ils: opt(z.int().min(0)),
    brand_model: opt(t(60)),
    age_years: opt(z.int().min(0).max(100)),
    standout: z.boolean().default(false),
    need_key: opt(t(60)),
    listing_url: https(),
    source_site: t(30),
    listed_at: opt(z.iso.datetime({ offset: true })),
    last_seen_live_at: opt(z.iso.datetime({ offset: true })),
    pickup_deadline: opt(z.iso.date()),
    on_board: z.boolean().default(true),
    yotis_updated_at: At,
    photos: z.array(PhotoInput).max(MAX_PHOTOS).optional(),
    /** Optional: the seller's contact for the board's WhatsApp/call buttons. null clears it. */
    contact: ContactInput.nullable().optional(),
  })
  .strict()
  .refine((v) => v.condition_score == null || v.condition_reason, { path: ["condition_reason"], message: "required with condition_score" })
  .refine((v) => v.worth_score == null || v.worth_reason, { path: ["worth_reason"], message: "required with worth_score" });
export type FindInput = z.infer<typeof FindInput>;
export type PhotoInput = z.infer<typeof PhotoInput>;

export const NeedsInput = z
  .object({
    needs: z
      .array(
        z
          .object({
            key: t(60),
            name: t(60),
            category: opt(z.enum(NEED_CATEGORY)),
            status: z.enum(NEED_STATUS),
            target: z.int().min(0).default(1),
            owned: z.int().min(0).default(0),
          })
          .strict(),
      )
      .max(300),
  })
  .strict();
export type NeedsInput = z.infer<typeof NeedsInput>;

export const SourceId = z.string().regex(/^[A-Za-z0-9._:-]{1,80}$/);

const SAFE_KEY = /^[a-z_]{1,40}$/;
/**
 * A loggable, returnable reason for a parse failure. Never includes a value, and only echoes an
 * unknown key's name when it looks like a plain field name (a key could itself carry private text).
 */
export function describeIssue(error: z.ZodError): { field: string; reason: string; message: string } {
  const issue = error.issues[0];
  if (issue?.code === "unrecognized_keys") {
    const key = issue.keys.find((k) => SAFE_KEY.test(k));
    const at = issue.path.filter((p) => typeof p === "number" || SAFE_KEY.test(String(p))).join(".");
    const field = [at, key ?? "?"].filter(Boolean).join(".");
    return { field, reason: `unknown_field:${field}`, message: "field not allowed" };
  }
  const field = (issue?.path ?? []).map(String).filter((p) => /^\d+$/.test(p) || SAFE_KEY.test(p)).join(".") || "?";
  return { field, reason: `invalid:${field}`, message: issue?.code ?? "invalid" };
}

export const OUTREACH_CHANNEL = ["whatsapp", "agora", "yad2", "facebook", "other"] as const;
/**
 * YOTIS messaged a seller on the owner's behalf. Only the channel and the time: no message text,
 * seller name, phone or chat link has a field here, so .strict() refuses all of them.
 */
export const OutreachInput = z
  .object({
    channel: z.enum(OUTREACH_CHANNEL),
    sent_at: At,
    idempotency_key: z.string().regex(/^[A-Za-z0-9._:-]{8,80}$/),
  })
  .strict();
export type OutreachInput = z.infer<typeof OutreachInput>;
