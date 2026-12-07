import type { BoardFind } from "./types";

// A Google Maps driving route through the stops in the order the member tapped them.
// Same contract as the Maayan app's `buildGoogleMapsRoute`: no `origin`, so Maps starts from
// the phone's location; the last stop is the destination, the rest are ordered waypoints.
// One stop is the single navigate button; several are the pickup route.

/** Google's universal URL takes at most 9 waypoints + the destination. */
export const MAX_ROUTE_STOPS = 10;

export type Stop = { query: string; exact: boolean };

/** Where a find's stop points: YOTIS's pickup address, else only its city, else nowhere. */
export function stopOf(f: Pick<BoardFind, "city" | "contact">): Stop | null {
  if (f.contact?.address) return { query: f.contact.address, exact: true };
  if (f.city) return { query: f.city, exact: false };
  return null;
}

export function mapsRouteHref(stops: Stop[]): string | null {
  if (!stops.length) return null;
  // "|" separates waypoints, so one inside an address would split it in two
  const q = stops.slice(0, MAX_ROUTE_STOPS).map((s) => encodeURIComponent(s.query.replace(/\|/g, " ")));
  const destination = q[q.length - 1];
  const waypoints = q.slice(0, -1);
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${destination}${waypoints.length ? `&waypoints=${waypoints.join("%7C")}` : ""}`;
}
