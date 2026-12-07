"use client";
import { deadlineLabel, priceLabel } from "@/lib/board/format";
import { CAR_SHORT, type BoardFind } from "@/lib/board/types";
import { ClaimControl } from "./ClaimControl";
import { ContactButtons } from "./ContactButtons";
import { needFor, Photo } from "./bits";
import { useBoard } from "./context";
import { RemoveButton } from "./RemoveButton";

export function FindRow({ find }: { find: BoardFind }) {
  const { needs, now, open, view } = useBoard();
  const price = priceLabel(find.price_ils);
  const dl = deadlineLabel(find.pickup_deadline, now);
  const line1 = [find.city, find.car_fit && CAR_SHORT[find.car_fit], dl].filter(Boolean).join(" · ");
  const scores = [find.condition_score && `מצב ${find.condition_score}`, find.worth_score && `שווה ${find.worth_score}`].filter(Boolean).join(" · ");
  const onOpen = () => open(find.source_id);
  return (
    <div className="li">
      {find.photos.length ? (
        <button className="lt" onClick={(e) => view(find.source_id, 0, e.currentTarget)} aria-label={`הגדלת התמונות של ${find.title}`}>
          <Photo find={find} />
        </button>
      ) : (
        <span className="lt">
          <span className="np">אין תמונה</span>
        </span>
      )}
      <div className="lm">
        <div className="lh">
          <div className="lb" onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()} role="button" tabIndex={0} aria-label={`פרטים: ${find.title}`}>
            <h2>
              {find.standout ? "★ " : ""}
              {find.title}
            </h2>
            <div className="l2">
              {price && <span className={`lp${find.price_ils === 0 ? " free" : ""}`}>{price}</span>}
              {price && line1 ? " · " : ""}
              {line1}
            </div>
            <div className="l2">
              {needFor(find, needs) && <span className="need">צריך · </span>}
              {scores}
              {find.state.availability_confirmed_at && <span className="need"> · אושר זמין</span>}
              {find.outreach.length > 0 && " · פנו למוכר"}
              {find.contact?.phone && " · יש מספר"}
              {find.contact?.address && " · יש כתובת"}
            </div>
          </div>
          <RemoveButton find={find} />
        </div>
        {find.state.status === "active" && (
          <div className="la">
            <ClaimControl find={find} />
            <ContactButtons find={find} icons />
          </div>
        )}
      </div>
    </div>
  );
}
