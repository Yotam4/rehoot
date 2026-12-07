import { stopOf } from "./route";
import type { BoardFind, Contact } from "./types";

// The board never sends anything: these links open the member's own WhatsApp / dialer.

/** wa.me to the seller with the draft typed in; with no number, WhatsApp asks which chat. */
export function whatsappHref(c: Contact): string | null {
  if (!c.phone && !c.wa_message) return null;
  const text = c.wa_message ? `?text=${encodeURIComponent(c.wa_message)}` : "";
  return `https://wa.me/${c.phone ? c.phone.slice(1) : ""}${text}`;
}

/** Just the chat with the seller, no draft (the pickup screen). Needs a number. */
export const chatHref = (c: Contact | null): string | null => (c?.phone ? `https://wa.me/${c.phone.slice(1)}` : null);

export const telHref = (c: Contact): string | null => (c.phone ? `tel:${c.phone}` : null);

/** Waze, driving to the pickup address, else to the item's city (Waze searches the text). */
export function navHref(f: Pick<BoardFind, "city" | "contact">): string | null {
  const s = stopOf(f);
  return s ? `https://waze.com/ul?q=${encodeURIComponent(s.query)}&navigate=yes` : null;
}
