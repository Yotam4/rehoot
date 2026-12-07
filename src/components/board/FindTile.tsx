"use client";
import type { BoardFind } from "@/lib/board/types";
import { ClaimControl } from "./ClaimControl";
import { ContactButtons } from "./ContactButtons";
import { Badges, needFor, Photo, Price } from "./bits";
import { useBoard } from "./context";
import { RemoveButton } from "./RemoveButton";

export function FindTile({ find }: { find: BoardFind }) {
  const { needs, now, open, view } = useBoard();
  const onOpen = () => open(find.source_id);
  return (
    <article className="tile">
      {find.photos.length ? (
        <button className="ph" onClick={(e) => view(find.source_id, 0, e.currentTarget)} aria-label={`הגדלת התמונות של ${find.title}`}>
          <Photo find={find} />
          <Price find={find} />
          <Badges find={find} now={now} short />
        </button>
      ) : (
        <div className="nophoto">
          <p>אין תמונה עדיין</p>
          <Price find={find} />
        </div>
      )}
      <div className="tb" onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()} role="button" tabIndex={0} aria-label={`פרטים: ${find.title}`}>
        <h2>{find.title}</h2>
        <p className="meta">
          {find.city}
          {needFor(find, needs) && (
            <>
              {" · "}
              <span className="need-ink">צריך</span>
            </>
          )}
        </p>
      </div>
      {find.state.status === "active" && (
        <div className="tf">
          <div className="tr">
            <ClaimControl find={find} />
            <RemoveButton find={find} />
          </div>
          <ContactButtons find={find} icons />
        </div>
      )}
    </article>
  );
}
