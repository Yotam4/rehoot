import { describe, expect, it } from "vitest";
import { ago, deadlineLabel, freshness, ilDaysBetween, priceLabel, when } from "./format";
import { EMPTY_STATE, type BoardFind } from "./types";

const now = new Date("2026-12-06T10:30:00+02:00");
const f = (o: Partial<BoardFind> = {}) => ({ state: EMPTY_STATE, last_seen_live_at: null, ...o }) as BoardFind;

describe("format", () => {
  it("priceLabel", () => {
    expect(priceLabel(0)).toBe("חינם");
    expect(priceLabel(1200)).toBe("₪1,200");
    expect(priceLabel(null)).toBeNull();
  });
  it("ago in Hebrew", () => {
    expect(ago("2026-12-06T05:30:00+02:00", now)).toBe("לפני 5 שעות");
    expect(ago("2026-12-05T20:00:00+02:00", now)).toBe("אתמול");
    expect(ago("2026-12-03T10:00:00+02:00", now)).toBe("לפני 3 ימים");
    // ICU's dual/singular forms come with "(1)"/"(2)"; people write them without
    const back = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
    expect(ago(back(1), now)).toBe("לפני דקה");
    expect(ago(back(60), now)).toBe("לפני שעה");
    expect(ago(back(120), now)).toBe("לפני שעתיים");
    expect(ago(back(14 * 24 * 60), now)).toBe("לפני שבועיים");
  });
  it("Israel midnight decides 'today', not UTC", () => {
    // 23:30 UTC on Dec 5 is 01:30 on Dec 6 in Israel: same Israel day as `now`
    expect(ilDaysBetween(new Date("2026-12-05T23:30:00Z"), now)).toBe(0);
    expect(when("2026-12-05T23:30:00Z", now)).toMatch(/^היום/);
  });
  it("freshness keeps found vs confirmed apart", () => {
    expect(freshness(f({ last_seen_live_at: "2026-12-06T05:30:00+02:00" }), [], now).text).toBe("המודעה נראתה פעילה לפני 5 שעות · לא אושר מול המוכר");
    expect(freshness(f(), [], now).text).toContain("לא אושר מול המוכר");
    const c = freshness(
      f({ state: { ...EMPTY_STATE, availability_confirmed_at: "2026-12-06T10:20:00+02:00", confirmed_by: "n" } }),
      [{ id: "n", display_name: "נועה", is_owner: false }],
      now,
    );
    expect(c).toEqual({ confirmed: true, by: "נועה", text: "היום 10:20" });
  });
  it("deadline labels", () => {
    expect(deadlineLabel("2026-12-06", now)).toBe("עד היום");
    expect(deadlineLabel("2026-12-07", now)).toBe("עד מחר");
    expect(deadlineLabel("2026-12-11", now)).toBe("עד יום שישי");
    expect(deadlineLabel("2026-12-20", now)).toBe("עד 20.12");
    expect(deadlineLabel("2026-12-01", now)).toBe("הדדליין עבר");
    expect(deadlineLabel(null, now)).toBeNull();
  });
});
