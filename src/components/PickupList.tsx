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
import { stopOf } from "@/lib/board/route";
import { RouteProvider, useRoute } from "@/components/route/Route";

export function PickupList({ finds }: { finds: BoardFind[] }) {
  return (
    <RouteProvider finds={groupForPickup(finds).flatMap((g) => g.finds)}>
      <Pickup finds={finds} />
    </RouteProvider>
  );
}

function Pickup({ finds }: { finds: BoardFind[] }) {
  const { members, now, open } = useBoard();
  const { active: routing, stops, toggle, hold } = useRoute();
  const [picked, setPicked] = useState("any");
  const all = groupForPickup(finds).flatMap((g) => g.finds);
  // only people who hold or wrote about something here; a person who drops out resets the filter
  const people = members.map((m) => ({ m, n: all.filter((f) => byPerson(f, m.id)).length })).filter((p) => p.n > 0);
  const person = people.some((p) => p.m.id === picked) ? picked : "any";
  const groups = groupForPickup(finds.filter((f) => byPerson(f, person)));

  return (
    <div className="pad">
      <h1 className="pagetitle">סבב איסוף</h1>
      <p className="meta" style={{ marginBottom: 18 }}>
        {routing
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
              const nav = navHref(f);
              const n = stops.indexOf(f.source_id) + 1;
              const stop = stopOf(f);
              return (
                <div className="prow" key={f.source_id}>
                  <button
                    className="row hold"
                    data-id={f.source_id}
                    {...hold}
                    onClick={() => (routing ? toggle(f.source_id) : open(f.source_id))}
                    aria-pressed={routing ? n > 0 : undefined}
                    aria-label={routing ? `${f.title}${n ? `, עצירה ${n}` : ""}${stop && !stop.exact ? ", לפי עיר בלבד" : ""}` : undefined}
                  >
                    <span className="th">{f.photos.length ? <Photo find={f} /> : null}</span>
                    <span className="t">
                      {f.title}
                      <span>
                        {routing && !stop
                          ? "אין כתובת ולא עיר"
                          : [f.city, routing && stop && !stop.exact ? "עיר בלבד" : routing && stop ? "יש כתובת" : null, nameOf(members, f.state.claimed_by), f.car_fit && CAR_SHORT[f.car_fit]].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {routing ? (
                      <span className={`stopn${n ? " on" : ""}`} aria-hidden="true">
                        {n || ""}
                      </span>
                    ) : (
                      <Avatar member={memberOf(members, f.state.claimed_by)} size={24} />
                    )}
                  </button>
                  {/* just the chat with the seller, no draft: to coordinate the pickup */}
                  {!routing && chat && (
                    <a className="cta wa sq" href={chat} target="_blank" rel="noopener noreferrer" aria-label={`וואטסאפ למוכר: ${f.title}`}>
                      <WaIcon />
                    </a>
                  )}
                  {!routing && nav && (
                    <a className={`cta sq${f.contact?.address ? " exact" : ""}`} href={nav} target="_blank" rel="noopener noreferrer" aria-label={f.contact?.address ? `ניווט לכתובת האיסוף ב־Google Maps: ${f.title}` : `ניווט ב־Google Maps ל${f.city} (אין כתובת מדויקת): ${f.title}`}>
                      <NavIcon />
                    </a>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
