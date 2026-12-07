"use client";
import { toast } from "sonner";
import { navHref, telHref, whatsappHref } from "@/lib/board/contact";
import type { BoardFind } from "@/lib/board/types";

export const WaIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
  </svg>
);
const PhoneIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
  </svg>
);

const CopyIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
  </svg>
);

export const NavIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="3 11 22 2 13 21 11 13 3 11" />
  </svg>
);

/**
 * WhatsApp (with YOTIS's draft typed in) and call. Opens the member's own app; the board sends
 * nothing. Navigate opens Google Maps to the pickup address (else the city). Each button hides when its data is missing;
 * nothing at all → nothing rendered.
 */
/** `icons`: every button a square icon (list rows and grid tiles, where there is no room for words). */
export function ContactButtons({ find, compact = false, icons = false }: { find: BoardFind; compact?: boolean; icons?: boolean }) {
  const c = find.contact;
  if (find.state.status !== "active") return null;
  const wa = c && whatsappHref(c);
  const tel = c && telHref(c);
  // navigate shows on every item: to YOTIS's pickup address, else to the item's city
  const nav = navHref(find);
  const exact = !!c?.address;
  if (!wa && !tel && !nav) return null;
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  // no number: WhatsApp can't open a chat, so offer the draft to copy and paste into one
  const copyOnly = !!c && !c.phone && !!c.wa_message;
  async function copy(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(c!.wa_message!);
      toast("ההודעה הועתקה. הדביקו אותה בצ׳אט עם המוכר.");
    } catch {
      toast("לא הצלחנו להעתיק. אפשר לסמן את ההודעה בפרטים ולהעתיק ידנית.");
    }
  }
  return (
    <div className={icons ? "contactbar icons" : "contactbar"} role="group" aria-label="יצירת קשר עם המוכר">
      {copyOnly && (
        <button type="button" className={icons ? "cta wa sq" : "cta wa"} onClick={copy} aria-label={icons ? "העתקת ההודעה למוכר" : undefined}>
          <CopyIcon />
          {!icons && "העתקת ההודעה"}
        </button>
      )}
      {wa && !copyOnly && (
        <a className={icons ? "cta wa sq" : "cta wa"} href={wa} target="_blank" rel="noopener noreferrer" onClick={stop} aria-label={icons ? "וואטסאפ למוכר" : undefined}>
          <WaIcon />
          {!icons && "וואטסאפ למוכר"}
        </a>
      )}
      {tel && (
        // on a card the call is a square icon beside WhatsApp (Mobbin: Vestiaire's secondary action)
        <a className={`cta${icons || (compact && wa) ? " sq" : ""}`} href={tel} onClick={stop} aria-label="חיוג למוכר">
          <PhoneIcon />
          {icons || (compact && wa) ? null : "חיוג"}
        </a>
      )}
      {nav && (
        // on a card it is always a square icon, like the call button beside WhatsApp; solid blue = a real address
        <a className={`cta${compact || icons ? " sq" : ""}${exact ? " exact" : ""}`} href={nav} target="_blank" rel="noopener noreferrer" onClick={stop} aria-label={exact ? "ניווט לאיסוף ב־Google Maps" : `ניווט ב־Google Maps ל${find.city} (אין כתובת מדויקת)`} title={exact ? "ניווט לכתובת האיסוף" : `ניווט ל${find.city}, אין כתובת מדויקת`}>
          <NavIcon />
          {compact || icons ? null : exact ? "ניווט לכתובת" : `ניווט ל${find.city}`}
        </a>
      )}
    </div>
  );
}
