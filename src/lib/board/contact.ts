import type { Contact } from "./types";

// The board never sends anything: these links open the member's own WhatsApp / dialer.

/** wa.me to the seller with the draft typed in; with no number, WhatsApp asks which chat. */
export function whatsappHref(c: Contact): string | null {
  if (!c.phone && !c.wa_message) return null;
  const text = c.wa_message ? `?text=${encodeURIComponent(c.wa_message)}` : "";
  return `https://wa.me/${c.phone ? c.phone.slice(1) : ""}${text}`;
}

export const telHref = (c: Contact): string | null => (c.phone ? `tel:${c.phone}` : null);
