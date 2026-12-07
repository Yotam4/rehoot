"use client";
import { freshness, outreachLabel } from "@/lib/board/format";
import { CAR_LABEL, type BoardFind } from "@/lib/board/types";
import { ClaimControl } from "./ClaimControl";
import { ContactButtons } from "./ContactButtons";
import { Badges, ListingLink, needFor, Photo, Price } from "./bits";
import { nameOf, useBoard } from "./context";
import { UploadButton } from "./UploadButton";
import { RemoveButton } from "./RemoveButton";

export function FindCard({ find }: { find: BoardFind }) {
  const { members, needs, now, open, view } = useBoard();
  const need = needFor(find, needs);
  const active = find.state.status === "active";
  const fr = freshness(find, members, now);
  const pick = find.pickup_note ?? (find.car_fit ? CAR_LABEL[find.car_fit] : null);
  const onOpen = () => open(find.source_id);
  return (
    <article className="cardx">
      {find.photos.length ? (
        <button className="ph" onClick={(e) => view(find.source_id, 0, e.currentTarget)} aria-label={`הגדלת התמונות של ${find.title}`}>
          <Photo find={find} />
          <Price find={find} />
          <Badges find={find} now={now} />
          {find.photos.length > 1 && <span className="count">1/{find.photos.length}</span>}
        </button>
      ) : (
        <div className="nophoto">
          <div>
            <p>אין תמונה עדיין</p>
            {active && <UploadButton find={find} />}
          </div>
          <Price find={find} />
          <Badges find={find} now={now} />
        </div>
      )}
      <div className="body" onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()} role="button" tabIndex={0} aria-label={`פרטים: ${find.title}`}>
        <h2>{find.title}</h2>
        <p className="meta">{[find.city, find.dimensions].filter(Boolean).join(" · ")}</p>
        {find.condition_note && <p className="line1">{find.condition_note}</p>}
        <div className="tags">
          {pick && <span className="tag">{pick}</span>}
          {need && <span className="tag need">ממלא צורך: {need.name} ({need.owned}/{need.target})</span>}
          {(find.condition_score || find.worth_score) && (
            <span className="tag">{[find.condition_score && `מצב ${find.condition_score}/10`, find.worth_score && `שווה ${find.worth_score}/10`].filter(Boolean).join(" · ")}</span>
          )}
        </div>
        <div className="fresh">
          {find.hidden_by_me ? (
            "הוסר רק אצלך · אפשר להחזיר מהפרטים"
          ) : active ? (
            fr.confirmed ? (
              <>
                <span className="ok">אושר זמין ע״י {fr.by}</span> · {fr.text}
              </>
            ) : (
              fr.text
            )
          ) : (
            `${find.state.status === "collected" ? "נאסף" : "לא רלוונטי"}${find.state.claimed_by ? ` · ${nameOf(members, find.state.claimed_by)}` : ""}`
          )}
        </div>
        {find.outreach[0] && <div className="fresh contacted">{outreachLabel(find.outreach[0], members, now)}</div>}
      </div>
      <ContactButtons find={find} compact />
      {active && (
        <div className="foot">
          <ClaimControl find={find} />
          <ListingLink find={find} />
          <RemoveButton find={find} />
        </div>
      )}
    </article>
  );
}
