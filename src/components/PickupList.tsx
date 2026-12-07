"use client";
import { useState } from "react";
import { deadlineLabel } from "@/lib/board/format";
import { byPerson, groupForPickup } from "@/lib/board/filters";
import { AREA_LABEL, CAR_SHORT, type BoardFind } from "@/lib/board/types";
import { Avatar } from "@/components/Avatar";
import { Photo } from "@/components/board/bits";
import { memberOf, nameOf, useBoard } from "@/components/board/context";
import { NavIcon, WaIcon } from "@/components/board/ContactButtons";
import { chatHref, navHref } from "@/lib/board/contact";
import { MAX_ROUTE_STOPS, mapsRouteHref, stopOf } from "@/lib/board/route";
import { useLongPress } from "@/lib/hooks/useLongPress";
import { toast } from "sonner";

export function PickupList({ finds }: { finds: BoardFind[] }) {
  const { members, now, open } = useBoard();
  const [picked, setPicked] = useState("any");
  const all = groupForPickup(finds).flatMap((g) => g.finds);
  // only people who hold or wrote about something here; a person who drops out resets the filter
  const people = members.map((m) => ({ m, n: all.filter((f) => byPerson(f, m.id)).length })).filter((p) => p.n > 0);
  const person = people.some((p) => p.m.id === picked) ? picked : "any";
  const groups = groupForPickup(finds.filter((f) => byPerson(f, person)));

  // Route mode (like the Maayan app): hold an item = stop 1, then each tap adds the next stop.
  // Tapping a numbered item takes it out and the rest renumber. null = not building a route.
  const [route, setRoute] = useState<string[] | null>(null);
  const byId = new Map(all.map((f) => [f.source_id, f]));
  const stops = (route ?? []).filter((id) => byId.has(id)); // an item that left the board drops out
  const toggle = (id: string) => {
    const f = byId.get(id);
    if (!f) return;
    const cur = route ?? [];
    if (cur.includes(id)) return setRoute(cur.filter((x) => x !== id));
    if (!stopOf(f)) return toast("לפריט הזה אין כתובת ולא עיר, אז אי אפשר לנווט אליו");
    if (stops.length >= MAX_ROUTE_STOPS) return toast(`עד ${MAX_ROUTE_STOPS} עצירות בניווט אחד`);
    setRoute([...cur, id]);
  };
  const hold = useLongPress((el) => toggle(el.dataset.id!));
  const href = mapsRouteHref(stops.map((id) => stopOf(byId.get(id)!)!));
  const inexact = stops.filter((id) => !stopOf(byId.get(id)!)!.exact).length;
  return (
    <div className="pad">
      <h1 className="pagetitle">סבב איסוף</h1>
      <p className="meta" style={{ marginBottom: 18 }}>
        {route
          ? "הקישו על הפריטים לפי סדר האיסוף. הקשה על מספר מוציאה אותו מהמסלול."
          : "מציאות שמישהו כבר עליהן, לפי אזור. לחיצה ארוכה על פריט מתחילה מסלול ניווט."}
      </p>
      {people.length > 1 && (
        <div className="chips" role="group" aria-label="סינון לפי מי על זה" style={{ paddingInline: 0, marginTop: -6 }}>
          <button className="chip" aria-pressed={person === "any"} onClick={() => setPicked("any")}>
            כולם · {all.length}
          </button>
          {people.map(({ m, n }) => (
            <button key={m.id} className="chip" aria-pressed={person === m.id} onClick={() => setPicked(m.id)}>
              {m.display_name} · {n}
            </button>
          ))}
        </div>
      )}
      {!groups.length && (
        <div className="empty">
          <strong>אין עדיין מה לאסוף</strong>
          כשמישהו לוחץ ״אני על זה״, המציאה מופיעה כאן.
        </div>
      )}
      {groups.map((g) => {
        const dl = deadlineLabel(g.earliestDeadline, now);
        return (
          <section className="group" key={g.area}>
            <h2>
              {AREA_LABEL[g.area]} · {g.finds.length}
            </h2>
            <p className="meta">
              {g.vanCount ? `${g.vanCount} צריכות טנדר` : "הכל נכנס לרכב או לא ידוע"}
              {dl ? ` · הדדליין הכי קרוב: ${dl}` : ""}
            </p>
            {g.finds.map((f) => {
              const chat = chatHref(f.contact);
              const nav = navHref(f.contact);
              const n = stops.indexOf(f.source_id) + 1;
              const stop = stopOf(f);
              return (
                <div className="prow" key={f.source_id}>
                  <button
                    className="row hold"
                    data-id={f.source_id}
                    {...hold}
                    onClick={() => (route ? toggle(f.source_id) : open(f.source_id))}
                    aria-pressed={route ? n > 0 : undefined}
                    aria-label={route ? `${f.title}${n ? `, עצירה ${n}` : ""}${stop && !stop.exact ? ", לפי עיר בלבד" : ""}` : undefined}
                  >
                    <span className="th">{f.photos.length ? <Photo find={f} /> : null}</span>
                    <span className="t">
                      {f.title}
                      <span>
                        {route && !stop
                          ? "אין כתובת ולא עיר"
                          : [f.city, route && stop && !stop.exact ? "עיר בלבד" : route && stop ? "יש כתובת" : null, nameOf(members, f.state.claimed_by), f.car_fit && CAR_SHORT[f.car_fit]].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {route ? (
                      <span className={`stopn${n ? " on" : ""}`} aria-hidden="true">
                        {n || ""}
                      </span>
                    ) : (
                      <Avatar member={memberOf(members, f.state.claimed_by)} size={24} />
                    )}
                  </button>
                  {/* just the chat with the seller, no draft: to coordinate the pickup */}
                  {!route && chat && (
                    <a className="cta wa sq" href={chat} target="_blank" rel="noopener noreferrer" aria-label={`וואטסאפ למוכר: ${f.title}`}>
                      <WaIcon />
                    </a>
                  )}
                  {!route && nav && (
                    <a className="cta sq" href={nav} target="_blank" rel="noopener noreferrer" aria-label={`ניווט לאיסוף בוויז: ${f.title}`}>
                      <NavIcon />
                    </a>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
      {route && <div style={{ height: 110 }} aria-hidden="true" />}
      {route && (
        <div className="routebar" role="region" aria-label="מסלול ניווט">
          <p className="meta" aria-live="polite">
            {stops.length === 0 ? "עוד לא נבחרו עצירות" : stops.length === 1 ? "עצירה אחת" : `${stops.length} עצירות`}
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
            <button className="ghost" onClick={() => setRoute(null)}>
              ביטול
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
