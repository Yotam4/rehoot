"use client";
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

export const NavIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="3 11 22 2 13 21 11 13 3 11" />
  </svg>
);

/**
 * WhatsApp (with YOTIS's draft typed in) and call. Opens the member's own app; the board sends
 * nothing. Navigate opens Waze to the pickup address. Each button hides when its data is missing;
 * nothing at all → nothing rendered.
 */
export function ContactButtons({ find, compact = false }: { find: BoardFind; compact?: boolean }) {
  const c = find.contact;
  if (!c || find.state.status !== "active") return null;
  const wa = whatsappHref(c);
  const tel = telHref(c);
  const nav = navHref(c);
  if (!wa && !tel && !nav) return null;
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div className="contactbar" role="group" aria-label="יצירת קשר עם המוכר">
      {wa && (
        <a className="cta wa" href={wa} target="_blank" rel="noopener noreferrer" onClick={stop}>
          <WaIcon />
          {c.phone ? "וואטסאפ למוכר" : "פתיחת ההודעה בוואטסאפ"}
        </a>
      )}
      {tel && (
        // on a card the call is a square icon beside WhatsApp (Mobbin: Vestiaire's secondary action)
        <a className={`cta${compact && wa ? " sq" : ""}`} href={tel} onClick={stop} aria-label="חיוג למוכר">
          <PhoneIcon />
          {compact && wa ? null : "חיוג"}
        </a>
      )}
      {nav && (
        <a className={`cta${compact && wa ? " sq" : ""}`} href={nav} target="_blank" rel="noopener noreferrer" onClick={stop} aria-label="ניווט לאיסוף בוויז">
          <NavIcon />
          {compact && wa ? null : "ניווט"}
        </a>
      )}
    </div>
  );
}
