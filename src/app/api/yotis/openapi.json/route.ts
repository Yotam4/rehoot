import { AREA, CAR_FIT, CATEGORY, NEED_CATEGORY, MAX_PHOTOS, NEED_STATUS } from "@/lib/yotis/schema";

// OpenAPI 3.1 for YOTIS (e.g. a ChatGPT Action). Built from the same enums as the schema. No data; reads req.url so it renders per request.

const str = (maxLength: number) => ({ type: "string", minLength: 1, maxLength });
const nul = (s: object) => ({ anyOf: [s, { type: "null" }] });
const int = (minimum: number, maximum?: number) => ({ type: "integer", minimum, ...(maximum != null ? { maximum } : {}) });
const dt = { type: "string", format: "date-time", description: "ISO 8601 with offset" };

const Find = {
  type: "object",
  additionalProperties: false,
  required: ["title", "category", "listing_url", "source_site", "yotis_updated_at"],
  properties: {
    title: str(140),
    price_ils: nul(int(0)),
    city: nul(str(40)),
    area: { type: "string", enum: AREA, default: "other" },
    category: { type: "string", enum: CATEGORY },
    dimensions: nul(str(60)),
    condition_note: nul(str(200)),
    to_check: nul(str(200)),
    pickup_note: nul({ ...str(120), description: "General only (e.g. 'קומה 3 בלי מעלית'). Never an address or phone." }),
    car_fit: nul({ type: "string", enum: CAR_FIT }),
    floor: nul(int(-3, 60)),
    elevator: nul({ type: "boolean" }),
    needs_disassembly: nul({ type: "boolean" }),
    condition_score: nul({ ...int(1, 10), description: "Condition judged from the photos. Requires condition_reason." }),
    condition_reason: nul(str(120)),
    worth_score: nul({ ...int(1, 10), description: "How worth it is. Requires worth_reason." }),
    worth_reason: nul(str(120)),
    est_new_price_ils: nul(int(0)),
    brand_model: nul(str(60)),
    age_years: nul(int(0, 100)),
    standout: { type: "boolean", default: false },
    need_key: nul({ ...str(60), description: "The checklist key (מפתח) this find fills" }),
    listing_url: { type: "string", format: "uri", pattern: "^https://" },
    source_site: str(30),
    listed_at: nul(dt),
    last_seen_live_at: nul(dt),
    pickup_deadline: nul({ type: "string", format: "date" }),
    on_board: { type: "boolean", default: true },
    yotis_updated_at: { ...dt, description: "Your own change time. Older or equal than stored = ignored." },
    photos: {
      type: "array",
      maxItems: MAX_PHOTOS,
      items: {
        oneOf: [
          { type: "object", additionalProperties: false, required: ["url"], properties: { url: { type: "string", format: "uri", pattern: "^https://" } } },
          { type: "object", additionalProperties: false, required: ["data"], properties: { data: { type: "string", description: "base64, ≤5 MB" } } },
        ],
      },
    },
    contact: { $ref: "#/components/schemas/Contact" },
  },
};

const Needs = {
  type: "object",
  additionalProperties: false,
  required: ["needs"],
  properties: {
    needs: {
      type: "array",
      maxItems: 300,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "name", "status"],
        properties: {
          key: str(60),
          name: str(60),
          category: nul({ type: "string", enum: NEED_CATEGORY }),
          status: { type: "string", enum: NEED_STATUS },
          target: { ...int(0), default: 1 },
          owned: { ...int(0), default: 0 },
        },
      },
    },
  },
};

const Contact = {
  type: ["object", "null"],
  additionalProperties: false,
  description: "The seller's number and/or a ready WhatsApp draft, for the board's WhatsApp + call buttons. Both optional; null or both empty clears it. 14 days max, deleted when the find leaves the board.",
  properties: {
    phone: { type: ["string", "null"], maxLength: 30, description: "Israeli number in any usual form, e.g. 054-1234567 or +972541234567. The only field where a phone is accepted." },
    whatsapp_message: { type: ["string", "null"], minLength: 1, maxLength: 600, description: "Ready Hebrew message the roommate sends from their own WhatsApp. No phone, link, address or email inside." },
    address: { type: ["string", "null"], minLength: 3, maxLength: 160, description: "Pickup address as plain text (street, number, city) for the roommates' navigate button (Google Maps). The only field where a street address is accepted. No phone, link or email inside. Send it only when the seller or listing gave it." },
  },
};

const Outreach = {
  type: "object",
  additionalProperties: false,
  required: ["channel", "sent_at", "idempotency_key"],
  properties: {
    channel: { type: "string", enum: ["whatsapp", "agora", "yad2", "facebook", "other"] },
    sent_at: { ...dt, description: "When the message went out (within the last 7 days, not in the future)" },
    idempotency_key: { type: "string", pattern: "^[A-Za-z0-9._:-]{8,80}$", description: "One per message; resending it is safe" },
  },
};

const sourceId = { name: "sourceId", in: "path", required: true, schema: { type: "string", pattern: "^[A-Za-z0-9._:-]{1,80}$" } };
const Result = { type: "object", properties: { outcome: { type: "string", enum: ["ok", "ignored_stale"] }, source_id: { type: "string" }, photos_saved: { type: "integer" }, warnings: { type: "array", items: { type: "string" } } } };
const Err = { type: "object", properties: { error: { type: "string" }, field: { type: "string" }, kind: { type: "string" }, message: { type: "string" } } };
const r = (desc: string, schema: object = Err) => ({ description: desc, content: { "application/json": { schema } } });

export function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return Response.json({
    openapi: "3.1.0",
    info: { title: "מציאות לדירה — YOTIS API", version: "1.0.0", description: "Post, update and hide apartment finds. Never send seller contact details, exact addresses, chat links or message history, except the seller phone and pickup address inside `contact`." },
    servers: [{ url: origin }],
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } }, schemas: { Find, Needs, Outreach, Contact } },
    security: [{ bearer: [] }],
    paths: {
      "/api/yotis/finds/{sourceId}": {
        put: { operationId: "upsertFind", parameters: [sourceId], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Find" } } } }, responses: { "200": r("stored or ignored as stale", Result), "400": r("invalid or private_data"), "401": r("bad key"), "413": r("too large") } },
        get: { operationId: "getFind", parameters: [sourceId], responses: { "200": r("the stored find", { type: "object" }), "404": r("not found") } },
        delete: { operationId: "hideFind", parameters: [sourceId, { name: "at", in: "query", required: false, schema: dt }], responses: { "200": r("hidden", Result), "404": r("not found") } },
      },
      "/api/yotis/finds/{sourceId}/contact": {
        put: {
          operationId: "setContact",
          description: "Add or replace the seller's number, your WhatsApp draft and/or the pickup address for this find (all three replace what was there) (also possible as `contact` inside upsertFind).",
          parameters: [sourceId],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Contact" } } } },
          responses: {
            "200": r("saved or cleared", { type: "object", properties: { outcome: { type: "string", enum: ["ok", "cleared"] }, source_id: { type: "string" }, has_phone: { type: "boolean" }, has_message: { type: "boolean" } } }),
            "400": r("invalid (field phone) or private_data in the draft"),
            "401": r("bad key"),
            "404": r("unknown or hidden find"),
            "409": r("not_active: the find is archived"),
          },
        },
        delete: { operationId: "clearContact", parameters: [sourceId], responses: { "200": r("cleared", { type: "object" }) } },
      },
      "/api/yotis/finds/{sourceId}/outreach": {
        post: {
          operationId: "recordOutreach",
          description: "You messaged this find's seller on the owner's behalf, after the owner approved this item and you saw the message go out. Records channel + time only, and claims the find for YOTIS if nobody holds it (a roommate's claim is kept). Never marks it available.",
          parameters: [sourceId],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Outreach" } } } },
          responses: {
            "200": r("recorded (ok) or already recorded under this key (duplicate)", { type: "object", properties: { outcome: { type: "string", enum: ["ok", "duplicate"] }, source_id: { type: "string" }, claim: { type: "string", enum: ["yotis", "member", "free", "not_active"] } } }),
            "400": r("invalid"),
            "401": r("bad key"),
            "403": r("yotis_revoked: the owner turned YOTIS off"),
            "404": r("unknown or hidden find"),
            "409": r("key_reused: this idempotency_key was used for another find"),
          },
        },
      },
      "/api/yotis/needs": {
        put: { operationId: "replaceNeeds", requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Needs" } } } }, responses: { "200": r("replaced", { type: "object", properties: { outcome: { type: "string" }, count: { type: "integer" } } }), "400": r("invalid") } },
      },
    },
  });
}
