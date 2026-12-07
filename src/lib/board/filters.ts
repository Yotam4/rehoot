import { ilDaysBetween, relevantDate } from "./format";
import type { Area, BoardFind, Category, Need } from "./types";

export type Tab = "all" | "free" | "mine" | "others";
export type Chip = "need" | "free_price" | "car" | "standout" | "shared" | "room";
export type Sort = "newest" | "deadline" | "worth" | "cheapest";
export type Since = "any" | "today" | "3d" | "week" | "month";
export type PriceMax = "any" | "0" | "200" | "500" | "1000";
export type ScoreMin = "any" | "cond7" | "worth7" | "both7";

export type View = {
  tab: Tab;
  chips: Chip[];
  q: string;
  sort: Sort;
  since: Since;
  category: Category | "any";
  area: Area | "any";
  priceMax: PriceMax;
  scoreMin: ScoreMin;
  /** A member id: finds that person holds or wrote to the seller about. */
  person: "any" | string;
};

export const DEFAULT_VIEW: View = { tab: "all", chips: [], q: "", sort: "newest", since: "any", category: "any", area: "any", priceMax: "any", scoreMin: "any", person: "any" };

export const SINCE_DAYS: Record<Exclude<Since, "any">, number> = { today: 0, "3d": 2, week: 6, month: 29 };

/** Checklist keys still open: wanted (נדרש/אופציונלי) and not yet owned. */
export function openNeedKeys(needs: Need[]): Set<string> {
  return new Set(needs.filter((n) => (n.status === "נדרש" || n.status === "אופציונלי") && n.owned < n.target).map((n) => n.key));
}

/** On this member's board: active, and not hidden by them ("remove only for me"). The archive is the rest. */
export const onMyBoard = (f: BoardFind) => f.state.status === "active" && !f.hidden_by_me;

const byTab = (f: BoardFind, tab: Tab, me: string) => {
  const c = f.state.claimed_by;
  if (tab === "free") return !c;
  if (tab === "mine") return c === me;
  if (tab === "others") return !!c && c !== me;
  return true;
};

export function counts(finds: BoardFind[], me: string): Record<Tab, number> {
  const a = finds.filter(onMyBoard);
  return { all: a.length, free: a.filter((f) => byTab(f, "free", me)).length, mine: a.filter((f) => byTab(f, "mine", me)).length, others: a.filter((f) => byTab(f, "others", me)).length };
}

/** The person filter (board dropdown + pickup chips): holds it, or messaged the seller about it. */
export const byPerson = (f: BoardFind, person: string) =>
  person === "any" || f.state.claimed_by === person || f.outreach.some((o) => o.member_id === person);

/** True when anything beyond the tab narrows the list (drives the "clear" button). */
export const isFiltered = (v: View) =>
  v.chips.length > 0 || v.q.trim() !== "" || v.since !== "any" || v.category !== "any" || v.area !== "any" || v.priceMax !== "any" || v.scoreMin !== "any" || v.person !== "any";

const norm = (s: string) => s.toLocaleLowerCase("he").replace(/[״"׳']/g, "");

export function applyView(finds: BoardFind[], v: View, ctx: { me: string; needs: Need[]; now: Date; archive?: boolean }): BoardFind[] {
  const open = openNeedKeys(ctx.needs);
  const q = norm(v.q.trim());
  const out = finds.filter((f) => {
    if (!!ctx.archive === onMyBoard(f)) return false;
    if (!ctx.archive && !byTab(f, v.tab, ctx.me)) return false;
    // chips aren't shown in the archive, so they don't filter it (else "הארכיון ריק" lies)
    for (const c of ctx.archive ? [] : v.chips) {
      if (c === "need" && !(f.need_key && open.has(f.need_key))) return false;
      if (c === "free_price" && f.price_ils !== 0) return false;
      if (c === "car" && f.car_fit !== "car") return false;
      if (c === "standout" && !f.standout) return false;
      if (c === "shared" && f.state.destination !== "shared") return false;
      if (c === "room" && !(f.state.destination === "room" && f.state.destination_member === ctx.me)) return false;
    }
    if (!byPerson(f, v.person)) return false;
    if (v.since !== "any" && ilDaysBetween(relevantDate(f), ctx.now) > SINCE_DAYS[v.since]) return false;
    if (v.category !== "any" && f.category !== v.category) return false;
    if (v.area !== "any" && f.area !== v.area) return false;
    if (v.priceMax !== "any" && (f.price_ils == null || f.price_ils > Number(v.priceMax))) return false;
    if (v.scoreMin === "cond7" || v.scoreMin === "both7") if ((f.condition_score ?? 0) < 7) return false;
    if (v.scoreMin === "worth7" || v.scoreMin === "both7") if ((f.worth_score ?? 0) < 7) return false;
    if (q && !norm([f.title, f.city ?? "", f.condition_note ?? "", f.brand_model ?? ""].join(" ")).includes(q)) return false;
    return true;
  });
  return sortFinds(out, v.sort);
}

const t = (s: string) => new Date(s).getTime();
export function sortFinds(finds: BoardFind[], sort: Sort): BoardFind[] {
  const a = [...finds];
  const newest = (x: BoardFind, y: BoardFind) => t(relevantDate(y)) - t(relevantDate(x));
  if (sort === "newest") return a.sort(newest);
  if (sort === "deadline")
    return a.sort((x, y) => (x.pickup_deadline ?? "9999") .localeCompare(y.pickup_deadline ?? "9999") || newest(x, y));
  if (sort === "worth") return a.sort((x, y) => (y.worth_score ?? -1) - (x.worth_score ?? -1) || newest(x, y));
  return a.sort((x, y) => (x.price_ils ?? Infinity) - (y.price_ils ?? Infinity) || newest(x, y));
}

export type PickupGroup = { area: Area; finds: BoardFind[]; vanCount: number; earliestDeadline: string | null };
/** Claimed, active finds grouped by area (then city), earliest deadline first, then bigger groups. */
export function groupForPickup(finds: BoardFind[]): PickupGroup[] {
  const by = new Map<Area, BoardFind[]>();
  for (const f of finds) if (onMyBoard(f) && f.state.claimed_by) by.set(f.area, [...(by.get(f.area) ?? []), f]);
  const groups = [...by].map(([area, list]) => {
    const sorted = [...list].sort((a, b) => (a.city ?? "").localeCompare(b.city ?? "", "he") || (a.pickup_deadline ?? "9999").localeCompare(b.pickup_deadline ?? "9999"));
    const dls = list.map((f) => f.pickup_deadline).filter((d): d is string => !!d).sort();
    return { area, finds: sorted, vanCount: list.filter((f) => f.car_fit === "van").length, earliestDeadline: dls[0] ?? null };
  });
  return groups.sort((a, b) => (a.earliestDeadline ?? "9999").localeCompare(b.earliestDeadline ?? "9999") || b.finds.length - a.finds.length);
}
