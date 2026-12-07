"use client";
import { createContext, useContext, useState } from "react";
import { toast } from "sonner";
import { MAX_ROUTE_STOPS, mapsRouteHref, stopOf } from "@/lib/board/route";
import type { BoardFind } from "@/lib/board/types";
import { useLongPress } from "@/lib/hooks/useLongPress";

// Route mode on the pickup screen (like the Maayan app): hold an item =
// stop 1, then each tap adds the next stop; tapping a numbered item takes it out and the rest
// renumber. One Google Maps link drives through them in that order. Not stored anywhere.

type Ctx = { active: boolean; stops: string[]; toggle: (id: string) => void; hold: ReturnType<typeof useLongPress>; cancel: () => void; finds: Map<string, BoardFind> };
const RouteCtx = createContext<Ctx | null>(null);

export function useRoute() {
  const c = useContext(RouteCtx);
  if (!c) throw new Error("useRoute outside <RouteProvider>");
  return c;
}

export function RouteProvider({ finds, children }: { finds: BoardFind[]; children: React.ReactNode }) {
  const [route, setRoute] = useState<string[] | null>(null);
  const byId = new Map(finds.map((f) => [f.source_id, f]));
  // an item that left the board (or the screen) drops out of the route
  const stops = (route ?? []).filter((id) => byId.get(id)?.state.status === "active");
  const toggle = (id: string) => {
    const f = byId.get(id);
    if (!f) return;
    if (stops.includes(id)) return setRoute(stops.filter((x) => x !== id));
    if (f.state.status !== "active") return toast("אפשר לנווט רק לפריטים שעוד על הלוח");
    if (!stopOf(f)) return toast("לפריט הזה אין כתובת ולא עיר, אז אי אפשר לנווט אליו");
    if (stops.length >= MAX_ROUTE_STOPS) return toast(`עד ${MAX_ROUTE_STOPS} עצירות בניווט אחד`);
    setRoute([...stops, id]);
  };
  const hold = useLongPress((el) => toggle(el.dataset.id!));
  return (
    <RouteCtx.Provider value={{ active: route !== null, stops, toggle, hold, cancel: () => setRoute(null), finds: byId }}>
      {children}
      {route !== null && <RouteBar />}
    </RouteCtx.Provider>
  );
}

/** The bottom bar while building a route: count, the Google Maps link, cancel. */
function RouteBar() {
  const { stops, finds, cancel } = useRoute();
  const all = stops.map((id) => stopOf(finds.get(id)!)!);
  const href = mapsRouteHref(all);
  const inexact = all.filter((s) => !s.exact).length;
  return (
    <>
      <div style={{ height: 110 }} aria-hidden="true" />
      <div className="routebar" role="region" aria-label="מסלול ניווט">
        <p className="meta" aria-live="polite">
          {stops.length === 0 ? "הקישו על פריטים לפי סדר האיסוף" : stops.length === 1 ? "עצירה אחת" : `${stops.length} עצירות`}
          {inexact ? ` · ${inexact === 1 ? "אחת לפי עיר בלבד" : `${inexact} לפי עיר בלבד`}` : ""}
        </p>
        <div className="acts">
          {href ? (
            <a className="claim" href={href} target="_blank" rel="noopener noreferrer">
              ניווט ב־Google Maps
            </a>
          ) : (
            <button className="claim" disabled>
              ניווט ב־Google Maps
            </button>
          )}
          <button className="ghost" onClick={cancel}>
            ביטול
          </button>
        </div>
      </div>
    </>
  );
}
