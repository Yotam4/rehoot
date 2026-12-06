"use client";
import { deadlineLabel } from "@/lib/board/format";
import { groupForPickup } from "@/lib/board/filters";
import { AREA_LABEL, CAR_SHORT, type BoardFind } from "@/lib/board/types";
import { Avatar } from "@/components/Avatar";
import { Photo } from "@/components/board/bits";
import { memberOf, nameOf, useBoard } from "@/components/board/context";

export function PickupList({ finds }: { finds: BoardFind[] }) {
  const { members, now, open } = useBoard();
  const groups = groupForPickup(finds);
  return (
    <div className="pad">
      <h1 className="pagetitle">סבב איסוף</h1>
      <p className="meta" style={{ marginBottom: 18 }}>
        מציאות שמישהו כבר עליהן, לפי אזור. אפשר לאסוף כמה בנסיעה אחת.
      </p>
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
            {g.finds.map((f) => (
              <button className="row" key={f.source_id} onClick={() => open(f.source_id)}>
                <span className="th">{f.photos.length ? <Photo find={f} /> : null}</span>
                <span className="t">
                  {f.title}
                  <span>{[f.city, nameOf(members, f.state.claimed_by), f.car_fit && CAR_SHORT[f.car_fit]].filter(Boolean).join(" · ")}</span>
                </span>
                <Avatar member={memberOf(members, f.state.claimed_by)} size={24} />
              </button>
            ))}
          </section>
        );
      })}
    </div>
  );
}
