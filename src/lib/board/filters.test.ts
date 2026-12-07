import { describe, expect, it } from "vitest";
import { applyView, counts, DEFAULT_VIEW, byPerson, groupForPickup, isFiltered, type View } from "./filters";
import { EMPTY_STATE, type BoardFind, type Need } from "./types";

const now = new Date("2026-12-06T10:00:00+02:00");
let n = 0;
const f = (o: Partial<BoardFind> & { claimed?: string | null; dest?: "shared" | "room"; destM?: string; status?: "active" | "collected" } = {}): BoardFind => {
  const { claimed = null, dest = null, destM = null, status = "active", ...rest } = o as never as Record<string, unknown> & { claimed: string | null; dest: "shared" | "room" | null; destM: string | null; status: "active" };
  return {
    source_id: `f${n++}`, title: "פריט", price_ils: 100, city: "תל אביב", area: "tel_aviv", category: "living", dimensions: null, condition_note: null, to_check: null, pickup_note: null,
    car_fit: null, floor: null, elevator: null, needs_disassembly: null, condition_score: 5, condition_reason: "x", worth_score: 5, worth_reason: "x", est_new_price_ils: null, brand_model: null,
    age_years: null, standout: false, need_key: null, listing_url: "https://a", source_site: "agora", listed_at: null, last_seen_live_at: null, pickup_deadline: null,
    created_at: "2026-12-06T08:00:00+02:00", photos: [], outreach: [], contact: null, hidden_by_me: false, state: { ...EMPTY_STATE, claimed_by: claimed, destination: dest, destination_member: destM, status }, ...(rest as Partial<BoardFind>),
  };
};
const me = "me";
const needs: Need[] = [
  { key: "sofa", name: "ספה", category: "living", status: "נדרש", target: 1, owned: 0 },
  { key: "fridge", name: "מקרר", category: "kitchen", status: "הושלם", target: 1, owned: 1 },
];
const view = (o: Partial<View>) => ({ ...DEFAULT_VIEW, ...o });
const ids = (a: BoardFind[]) => a.map((x) => x.source_id);
const run = (list: BoardFind[], o: Partial<View>, archive = false) => ids(applyView(list, view(o), { me, needs, now, archive }));

describe("tabs and counts", () => {
  const free = f(), mine = f({ claimed: me }), other = f({ claimed: "dana" }), done = f({ claimed: me, status: "collected" });
  const all = [free, mine, other, done];
  it("each tab, and the archive", () => {
    expect(run(all, { tab: "free" })).toEqual([free.source_id]);
    expect(run(all, { tab: "mine" })).toEqual([mine.source_id]);
    expect(run(all, { tab: "others" })).toEqual([other.source_id]);
    expect(run(all, {}).length).toBe(3);
    expect(run(all, {}, true)).toEqual([done.source_id]);
  });
  it("the archive ignores the (hidden) chips but keeps search/dropdowns (review R1 M3)", () => {
    expect(run(all, { chips: ["free_price", "room"] }, true)).toEqual([done.source_id]);
    expect(run(all, { category: "kitchen" }, true)).toEqual([]);
  });
  it("counts skip the archive", () => expect(counts(all, me)).toEqual({ all: 3, free: 1, mine: 1, others: 1 }));
});

describe("chips", () => {
  it("need excludes a need marked done", () => {
    const a = f({ need_key: "sofa" }), b = f({ need_key: "fridge" }), c = f();
    expect(run([a, b, c], { chips: ["need"] })).toEqual([a.source_id]);
  });
  it("free price, car, standout, shared, my room", () => {
    const zero = f({ price_ils: 0 }), car = f({ car_fit: "car" }), star = f({ standout: true });
    const shared = f({ claimed: "dana", dest: "shared" }), myRoom = f({ claimed: me, dest: "room", destM: me }), herRoom = f({ claimed: "dana", dest: "room", destM: "dana" });
    const all = [zero, car, star, shared, myRoom, herRoom];
    expect(run(all, { chips: ["free_price"] })).toEqual([zero.source_id]);
    expect(run(all, { chips: ["car"] })).toEqual([car.source_id]);
    expect(run(all, { chips: ["standout"] })).toEqual([star.source_id]);
    expect(run(all, { chips: ["shared"] })).toEqual([shared.source_id]);
    expect(run(all, { chips: ["room"] })).toEqual([myRoom.source_id]);
  });
});

describe("dropdowns", () => {
  it("since uses listed_at, else created_at, in Israel days", () => {
    const today = f({ listed_at: "2026-12-06T00:30:00+02:00" });
    const lateLastNightUtc = f({ listed_at: "2026-12-05T22:30:00Z" }); // 00:30 Dec 6 in Israel
    const twoDays = f({ listed_at: "2026-12-04T09:00:00+02:00" });
    const tenDays = f({ listed_at: "2026-11-26T09:00:00+02:00" });
    const noListed = f({ listed_at: null, created_at: "2026-12-06T07:00:00+02:00" });
    const all = [today, lateLastNightUtc, twoDays, tenDays, noListed];
    expect(run(all, { since: "today" }).sort()).toEqual([today, lateLastNightUtc, noListed].map((x) => x.source_id).sort());
    expect(run(all, { since: "3d" })).toContain(twoDays.source_id);
    expect(run(all, { since: "week" })).not.toContain(tenDays.source_id);
    expect(run(all, { since: "month" })).toContain(tenDays.source_id);
  });
  it("filters the scooter category while retaining existing categories", () => {
    const scooter = f({ category: "scooters" });
    const sofa = f({ category: "living" });
    expect(run([scooter, sofa], { category: "scooters" })).toEqual([scooter.source_id]);
    expect(run([scooter, sofa], { category: "living" })).toEqual([sofa.source_id]);
  });
  it("category, area, price, scores", () => {
    const k = f({ category: "kitchen", area: "hadera", price_ils: 0, condition_score: 8, worth_score: 6 });
    const l = f({ category: "living", price_ils: 600, condition_score: 6, worth_score: 9 });
    const unknownPrice = f({ price_ils: null });
    const all = [k, l, unknownPrice];
    expect(run(all, { category: "kitchen" })).toEqual([k.source_id]);
    expect(run(all, { area: "hadera" })).toEqual([k.source_id]);
    expect(run(all, { priceMax: "500" })).toEqual([k.source_id]);
    expect(run(all, { priceMax: "0" })).toEqual([k.source_id]);
    expect(run(all, { scoreMin: "cond7" })).toEqual([k.source_id]);
    expect(run(all, { scoreMin: "worth7" })).toEqual([l.source_id]);
    expect(run(all, { scoreMin: "both7" })).toEqual([]);
  });
  it("search matches title, city, condition note and brand, ignoring ״ and case", () => {
    const a = f({ title: "מקרר סמסונג" }), b = f({ city: "הוד השרון" }), c = f({ condition_note: "כתם קטן" }), d = f({ brand_model: "Bosch Serie 4" });
    const all = [a, b, c, d];
    expect(run(all, { q: "סמסונג" })).toEqual([a.source_id]);
    expect(run(all, { q: "הוד" })).toEqual([b.source_id]);
    expect(run(all, { q: "כתם" })).toEqual([c.source_id]);
    expect(run(all, { q: "bosch" })).toEqual([d.source_id]);
  });
  it("isFiltered ignores the tab and sort", () => {
    expect(isFiltered(view({ tab: "mine", sort: "worth" }))).toBe(false);
    expect(isFiltered(view({ since: "today" }))).toBe(true);
  });
});

describe("sort", () => {
  const old = f({ listed_at: "2026-12-01T10:00:00+02:00", worth_score: 9, price_ils: 50, pickup_deadline: "2026-12-07" });
  const fresh = f({ listed_at: "2026-12-06T09:00:00+02:00", worth_score: 4, price_ils: 0 });
  const mid = f({ listed_at: "2026-12-04T10:00:00+02:00", worth_score: null, price_ils: null, pickup_deadline: "2026-12-06" });
  const all = [old, fresh, mid];
  it("newest by relevant date", () => expect(run(all, { sort: "newest" })).toEqual([fresh, mid, old].map((x) => x.source_id)));
  it("deadline first, no deadline last", () => expect(run(all, { sort: "deadline" })).toEqual([mid, old, fresh].map((x) => x.source_id)));
  it("worth, unknown last", () => expect(run(all, { sort: "worth" })).toEqual([old, fresh, mid].map((x) => x.source_id)));
  it("cheapest, unknown last", () => expect(run(all, { sort: "cheapest" })).toEqual([fresh, old, mid].map((x) => x.source_id)));
});

describe("groupForPickup", () => {
  it("empty input", () => expect(groupForPickup([])).toEqual([]));
  it("claimed active only, grouped by area, earliest deadline first", () => {
    const a = f({ claimed: me, area: "hadera", car_fit: "van", pickup_deadline: "2026-12-08" });
    const b = f({ claimed: "dana", area: "tel_aviv" });
    const c = f({ claimed: "dana", area: "tel_aviv", car_fit: "van" });
    const unclaimed = f({ area: "hadera" });
    const g = groupForPickup([a, b, c, unclaimed]);
    expect(g.map((x) => x.area)).toEqual(["hadera", "tel_aviv"]);
    expect(g[0]).toMatchObject({ vanCount: 1, earliestDeadline: "2026-12-08" });
    expect(g[1].finds).toHaveLength(2);
  });
});

describe("person filter", () => {
  const held = f({ claimed: "y" });
  const wrote = f({ claimed: "dana", outreach: [{ member_id: "y", channel: "agora", sent_at: "2026-12-06T08:00:00Z" }] });
  const other = f({ claimed: "dana" });
  const free = f();
  const list = [held, wrote, other, free];
  it("matches what the person holds or wrote to the seller about", () => {
    expect(list.filter((x) => byPerson(x, "y"))).toEqual([held, wrote]);
    expect(list.filter((x) => byPerson(x, "dana"))).toEqual([wrote, other]);
    expect(list.filter((x) => byPerson(x, "any"))).toEqual(list);
  });
  it("narrows the board and counts as a filter", () => {
    const v: View = { ...DEFAULT_VIEW, person: "y" };
    expect(applyView(list, v, { me, needs, now }).map((x) => x.source_id).sort()).toEqual([held.source_id, wrote.source_id].sort());
    expect(isFiltered(v)).toBe(true);
    expect(isFiltered(DEFAULT_VIEW)).toBe(false);
  });
});

describe("removed only for me", () => {
  it("leaves my board, my counts and my pickup; shows in my archive", () => {
    const hidden = f({ hidden_by_me: true, claimed: me });
    const kept = f({ claimed: me });
    const list = [hidden, kept];
    expect(applyView(list, DEFAULT_VIEW, { me, needs, now }).map((x) => x.source_id)).toEqual([kept.source_id]);
    expect(applyView(list, DEFAULT_VIEW, { me, needs, now, archive: true }).map((x) => x.source_id)).toEqual([hidden.source_id]);
    expect(counts(list, me).all).toBe(1);
    expect(groupForPickup(list).flatMap((g) => g.finds).map((x) => x.source_id)).toEqual([kept.source_id]);
  });
});
