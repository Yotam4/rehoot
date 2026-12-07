import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeIlPhone } from "./phone";
import { scanText, type PiiHit } from "./piiGuard";
import type { ContactInput } from "./schema";

export type ContactValue = { phone: string | null; message: string | null; address: string | null };
export type ContactCheck = ({ ok: true } & ContactValue) | { ok: false; error: "invalid" | "private_data"; field: string; kind?: PiiHit["kind"]; message?: string };

/** Validates a contact before anything is stored. Never echoes the number. */
export function checkContact(c: ContactInput, prefix = "contact."): ContactCheck {
  // empty is fine: YOTIS found no number (or wrote no draft)
  const raw = c.phone?.trim() || null;
  const phone = raw === null ? null : normalizeIlPhone(raw);
  if (raw !== null && !phone) return { ok: false, error: "invalid", field: `${prefix}phone`, message: "an Israeli phone number, e.g. 054-1234567 or +972541234567" };
  const message = c.whatsapp_message ?? null;
  const hit = message ? scanText(`${prefix}whatsapp_message`, message) : null;
  if (hit) return { ok: false, error: "private_data", field: hit.field, kind: hit.kind };
  // the pickup address: a street and number is the point here, but nothing else private
  const address = c.address ?? null;
  if (address !== null && (address.length < 3 || /https?:|www\./i.test(address)))
    return { ok: false, error: "invalid", field: `${prefix}address`, message: "a street address or place name as text, 3-160 characters, no link" };
  const ah = address ? scanText(`${prefix}address`, address) : null;
  if (ah && ah.kind !== "street") return { ok: false, error: "private_data", field: ah.field, kind: ah.kind };
  return { ok: true, phone, message, address };
}

/** The one writer path for find_contacts (both the find PUT and the /contact endpoint use it). */
export async function saveContact(sb: SupabaseClient, sourceId: string, c: ContactValue | null) {
  if (c === null) {
    const { error } = await sb.rpc("yotis_clear_contact", { p_source_id: sourceId });
    return error ? { outcome: "error" as const, code: error.code } : { outcome: "cleared" as const };
  }
  const { data, error } = await sb.rpc("yotis_set_contact", { p_source_id: sourceId, p_phone: c.phone, p_message: c.message, p_address: c.address });
  return error ? { outcome: "error" as const, code: error.code } : { outcome: data as "ok" | "not_found" | "not_active" };
}
