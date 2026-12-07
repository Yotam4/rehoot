import { CHANNEL_LABEL, type BoardFind, type Member, type Outreach } from "./types";

export const TZ = "Asia/Jerusalem";
const rtf = new Intl.RelativeTimeFormat("he", { numeric: "auto" });
// ICU's Hebrew dual/singular forms carry the number in brackets ("לפני שעה (1)", "לפני שבועיים (2)").
const rel = (n: number, unit: Intl.RelativeTimeFormatUnit) => rtf.format(n, unit).replace(/\s*\(\d+\)/, "");
const nf = new Intl.NumberFormat("he-IL");

/** YYYY-MM-DD of an instant in Israel. */
export function ilDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
const dayNum = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;
/** Whole Israel days from `a` to `b` (both instants or YYYY-MM-DD). */
export function ilDaysBetween(a: Date | string, b: Date | string): number {
  const da = typeof a === "string" && a.length === 10 ? a : ilDay(new Date(a));
  const db = typeof b === "string" && b.length === 10 ? b : ilDay(new Date(b));
  return dayNum(db) - dayNum(da);
}
const hhmm = (d: Date) => new Intl.DateTimeFormat("he-IL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

/** "לפני 5 שעות", "אתמול", "לפני 3 ימים". */
export function ago(iso: string, now: Date): string {
  const t = new Date(iso);
  const mins = Math.round((now.getTime() - t.getTime()) / 60_000);
  if (mins < 1) return "עכשיו";
  if (mins < 60) return rel(-mins, "minute");
  const days = ilDaysBetween(t, now);
  if (days === 0) return rel(-Math.round(mins / 60), "hour");
  if (days < 7) return rel(-days, "day");
  if (days < 30) return rel(-Math.floor(days / 7), "week");
  return rel(-Math.floor(days / 30), "month");
}

/** "היום 10:20", "אתמול 18:05", "3.12". */
export function when(iso: string, now: Date): string {
  const t = new Date(iso);
  const days = ilDaysBetween(t, now);
  if (days === 0) return `היום ${hhmm(t)}`;
  if (days === 1) return `אתמול ${hhmm(t)}`;
  return new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "numeric", month: "numeric" }).format(t);
}

/** "YOTIS פנה באגורה ב־10:32", "YOTIS פנה בוואטסאפ אתמול ב־18:05", "YOTIS פנה ב־3.12". */
export function outreachLabel(o: Outreach, members: Member[], now: Date): string {
  const t = new Date(o.sent_at);
  const days = ilDaysBetween(t, now);
  const at = days <= 0 ? `ב־${hhmm(t)}` : days === 1 ? `אתמול ב־${hhmm(t)}` : `ב־${new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "numeric", month: "numeric" }).format(t)}`;
  const who = members.find((m) => m.id === o.member_id)?.display_name ?? "שותף לשעבר";
  return [who, "פנה", CHANNEL_LABEL[o.channel], at].filter(Boolean).join(" ");
}

export function priceLabel(p: number | null): string | null {
  if (p == null) return null;
  return p === 0 ? "חינם" : `₪${nf.format(p)}`;
}
export const ils = (n: number) => `₪${nf.format(n)}`;

export type Freshness = { confirmed: boolean; by?: string; text: string };
/** Keeps "listing found" apart from "availability confirmed". */
export function freshness(f: BoardFind, members: Member[], now: Date): Freshness {
  const s = f.state;
  if (s.availability_confirmed_at) {
    const by = members.find((m) => m.id === s.confirmed_by)?.display_name ?? "";
    return { confirmed: true, by, text: when(s.availability_confirmed_at, now) };
  }
  const seen = f.last_seen_live_at ? `המודעה נראתה פעילה ${ago(f.last_seen_live_at, now)}` : "לא ידוע מתי המודעה נראתה פעילה";
  return { confirmed: false, text: `${seen} · לא אושר מול המוכר` };
}

const WEEKDAY = new Intl.DateTimeFormat("he-IL", { timeZone: "UTC", weekday: "long" });
/** Pickup deadline badge: "היום", "מחר", "עד יום שישי", "עד 12.12", or "עבר" (past). */
export function deadlineLabel(date: string | null, now: Date): string | null {
  if (!date) return null;
  const d = ilDaysBetween(ilDay(now), date);
  if (d < 0) return "הדדליין עבר";
  if (d === 0) return "עד היום";
  if (d === 1) return "עד מחר";
  if (d < 7) return `עד ${WEEKDAY.format(new Date(`${date}T12:00:00Z`))}`;
  return `עד ${+date.slice(8, 10)}.${+date.slice(5, 7)}`;
}

/** The date that makes a find "new": when the ad went up, else when YOTIS posted it. */
export const relevantDate = (f: Pick<BoardFind, "listed_at" | "created_at">) => f.listed_at ?? f.created_at;
