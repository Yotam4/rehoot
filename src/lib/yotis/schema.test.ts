import { describe, expect, it } from "vitest";
import { FindInput, NeedsInput, describeIssue } from "./schema";

const base = {
  title: "שידה",
  category: "bedrooms",
  listing_url: "https://www.agora.co.il/x",
  source_site: "agora",
  yotis_updated_at: "2026-12-06T10:00:00+02:00",
};

describe("FindInput", () => {
  it("accepts a minimal payload and applies defaults", () => {
    const r = FindInput.parse(base);
    expect(r).toMatchObject({ area: "other", standout: false, on_board: true });
  });
  it("accepts the electric scooter category without changing needs", () => {
    expect(FindInput.parse({ ...base, category: "scooters" }).category).toBe("scooters");
    expect(NeedsInput.parse({ needs: [{ key: "bed", name: "מיטה", status: "נדרש" }] }).needs[0].category).toBeUndefined();
    expect(NeedsInput.safeParse({ needs: [{ key: "scooter", name: "קורקינט", category: "scooters", status: "אופציונלי" }] }).success).toBe(false);
  });
  it("refuses an unknown key, naming it", () => {
    const r = FindInput.safeParse({ ...base, address: "x" });
    expect(r.success).toBe(false);
    expect(describeIssue(r.error!)).toMatchObject({ reason: "unknown_field:address" });
  });
  it("never echoes an unsafe key name", () => {
    const r = FindInput.safeParse({ ...base, "PRIVATE-MARKER-7f3a": 1 });
    expect(JSON.stringify(describeIssue(r.error!))).not.toContain("MARKER");
  });
  it("refuses an unknown key inside a photo", () => {
    expect(FindInput.safeParse({ ...base, photos: [{ url: "https://cdn.agora.co.il/a.jpg", caption: "x" }] }).success).toBe(false);
  });
  it("refuses http, 5 photos, a score without a reason", () => {
    expect(FindInput.safeParse({ ...base, listing_url: "http://a.com" }).success).toBe(false);
    const p = { url: "https://cdn.agora.co.il/a.jpg" };
    expect(FindInput.safeParse({ ...base, photos: [p, p, p, p, p] }).success).toBe(false);
    expect(FindInput.safeParse({ ...base, condition_score: 7 }).success).toBe(false);
    expect(FindInput.safeParse({ ...base, worth_score: 7, worth_reason: "זול מחדש" }).success).toBe(true);
  });
  it("refuses a timestamp without an offset and a non-integer price", () => {
    expect(FindInput.safeParse({ ...base, yotis_updated_at: "2026-12-06T10:00:00" }).success).toBe(false);
    expect(FindInput.safeParse({ ...base, price_ils: 10.5 }).success).toBe(false);
  });
  it("never echoes a value in its message", () => {
    const r = FindInput.safeParse({ ...base, category: "PRIVATE-MARKER-7f3a" });
    expect(JSON.stringify(describeIssue(r.error!))).not.toContain("MARKER");
  });
});

describe("NeedsInput", () => {
  it("is strict on each item (no הערות)", () => {
    expect(NeedsInput.safeParse({ needs: [{ key: "bed", name: "מיטה", status: "נדרש", notes: "x" }] }).success).toBe(false);
    expect(NeedsInput.parse({ needs: [{ key: "bed", name: "מיטה", status: "נדרש" }] }).needs[0]).toMatchObject({ target: 1, owned: 0 });
  });
});
