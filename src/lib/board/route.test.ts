import { describe, expect, it } from "vitest";
import { MAX_ROUTE_STOPS, mapsRouteHref, stopOf } from "./route";

const f = (city: string | null, address: string | null = null) => ({ city, contact: address ? { phone: null, wa_message: null, address, expires_at: "x" } : null });

describe("route", () => {
  it("a stop is the address, else the city (marked not exact), else none", () => {
    expect(stopOf(f("רחובות", "הרצל 12, רחובות"))).toEqual({ query: "הרצל 12, רחובות", exact: true });
    expect(stopOf(f("רחובות"))).toEqual({ query: "רחובות", exact: false });
    expect(stopOf(f(null))).toBeNull();
  });
  it("one stop: just a destination, from the phone's location (no origin)", () => {
    const u = mapsRouteHref([{ query: "תל אביב", exact: false }])!;
    expect(u).toBe(`https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent("תל אביב")}`);
    expect(u).not.toContain("origin=");
  });
  it("keeps the tapped order: the last is the destination, the rest waypoints in order", () => {
    const u = new URL(mapsRouteHref(["א 1", "ב|2", "ג&3"].map((query) => ({ query, exact: true })))!);
    expect(u.searchParams.get("destination")).toBe("ג&3");
    expect(u.searchParams.get("waypoints")!.split("|")).toEqual(["א 1", "ב 2"]);
  });
  it("nothing picked: no link; over the cap: trimmed to the first stops", () => {
    expect(mapsRouteHref([])).toBeNull();
    const many = Array.from({ length: 12 }, (_, i) => ({ query: `s${i + 1}`, exact: true }));
    const u = new URL(mapsRouteHref(many)!);
    expect(u.searchParams.get("destination")).toBe(`s${MAX_ROUTE_STOPS}`);
    expect(u.searchParams.get("waypoints")!.split("|")).toHaveLength(MAX_ROUTE_STOPS - 1);
  });
});
