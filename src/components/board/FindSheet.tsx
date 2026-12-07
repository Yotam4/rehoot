"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";
import { ago, deadlineLabel, freshness, ils, outreachLabel, priceLabel, when } from "@/lib/board/format";
import { rpcMessage } from "@/lib/board/rpcErrors";
import { useAwaitServer } from "@/lib/useAwaitServer";
import { CAR_LABEL, CATEGORY_LABEL, type BoardFind } from "@/lib/board/types";
import { RemoveButton } from "./RemoveButton";
import { ClaimControl } from "./ClaimControl";
import { ListingLink, needFor, Photo } from "./bits";
import { memberOf, nameOf, useBoard } from "./context";
import { ContactButtons } from "./ContactButtons";
import { UploadButton } from "./UploadButton";

export function FindSheet({ find, onClose }: { find: BoardFind | null; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<number | null>(null);
  const on = !!find;

  // A modal dialog: focus moves in, Escape closes, the page behind is inert (no Tab into it, hidden
  // from screen readers), focus returns to the opener on close.
  useEffect(() => {
    if (!on) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const behind = [...document.querySelectorAll<HTMLElement>("[data-behind-sheet]")];
    behind.forEach((el) => el.setAttribute("inert", ""));
    const onKey = (e: KeyboardEvent) => {
      // Escape closes the photo viewer or the remove dialog first, not the sheet under them
      if (e.key === "Escape" && !document.querySelector(".viewer.on, dialog[open]")) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      behind.forEach((el) => el.removeAttribute("inert"));
      prev?.focus?.();
    };
  }, [on, onClose]);

  return (
    <>
      <div className={`scrim${on ? " on" : ""}`} onClick={onClose} />
      <section
        ref={ref}
        className={`sheet${on ? " on" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={find ? `פרטים: ${find.title}` : "פרטי מציאה"}
        aria-hidden={!on}
        tabIndex={-1}
        style={drag != null ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined}
      >
        <div
          className="grab"
          aria-hidden="true"
          onPointerDown={(e) => {
            start.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => start.current != null && setDrag(Math.max(0, e.clientY - start.current))}
          onPointerUp={() => {
            if ((drag ?? 0) > 110) onClose();
            start.current = null;
            setDrag(null);
          }}
          onPointerCancel={() => {
            start.current = null;
            setDrag(null);
          }}
        >
          <i />
        </div>
        {on && (
          <button className="sheet-x" onClick={onClose} aria-label="סגירה">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
        {find && <SheetBody find={find} onClose={onClose} />}
      </section>
    </>
  );
}

function SheetBody({ find, onClose }: { find: BoardFind; onClose: () => void }) {
  const { me, members, needs, now, view, refresh } = useBoard();
  const [sending, setSending] = useState(false);
  const s = find.state;
  // every write here changes find.state; hold the controls until the refreshed state arrives
  const settle = useAwaitServer(JSON.stringify(s));
  const busy = sending || settle.waiting;
  const mine = s.claimed_by === me.id;
  const can = mine || me.is_owner;
  const active = s.status === "active";
  const fr = freshness(find, members, now);
  const need = needFor(find, needs);
  const dl = deadlineLabel(find.pickup_deadline, now);
  const price = priceLabel(find.price_ils);

  async function act(fn: string, args: Record<string, unknown>, ok: string, close = false) {
    if (busy) return;
    setSending(true);
    const { error } = await browserClient().rpc(fn, { p_source_id: find.source_id, ...args });
    setSending(false);
    if (!error) settle.hold();
    toast(error ? rpcMessage(error) : ok);
    if (!error && close) onClose();
    refresh();
  }

  return (
    <>
      <div className="sbody">
        {find.photos.length ? (
          <div className="strip">
            {find.photos.map((_, k) => (
              <button key={k} onClick={(e) => view(find.source_id, k, e.currentTarget)} aria-label={`תמונה ${k + 1} מתוך ${find.photos.length}`}>
                <Photo find={find} index={k} />
              </button>
            ))}
          </div>
        ) : (
          <div className="nophoto" style={{ borderRadius: 14 }}>
            <div>
              <p>אין תמונה עדיין. אפשר להעלות אחת (עד 4).</p>
              {active && <UploadButton find={find} />}
            </div>
          </div>
        )}
        {find.photos.length > 0 && find.photos.length < 4 && active && (
          <div style={{ marginTop: 8 }}>
            <UploadButton find={find} />
          </div>
        )}
        <h3>{find.title}</h3>
        <div className="bigp">
          {price ?? "מחיר לא ידוע"}
          {find.est_new_price_ils != null && (
            <span className="meta" style={{ fontWeight: 400 }}>
              {" "}
              · חדש בערך {ils(find.est_new_price_ils)}
            </span>
          )}
        </div>
        <p className="meta">
          {[find.city, `מקור: ${find.source_site}`, find.listed_at && `עלתה ${ago(find.listed_at, now)}`].filter(Boolean).join(" · ")}
        </p>

        {active && (find.contact || find.city) && (
          <div className="sec">
            <h4>{find.contact ? "יצירת קשר עם המוכר" : "ניווט"}</h4>
            {find.contact?.wa_message && (
              <>
                <p className="note" style={{ margin: "0 0 6px" }}>ההודעה שיותיס הכין. היא נפתחת בוואטסאפ ואפשר לערוך אותה לפני ששולחים:</p>
                <blockquote className="draft" style={{ marginBottom: 10 }}>{find.contact.wa_message}</blockquote>
              </>
            )}
            <ContactButtons find={find} />
            {find.contact && !find.contact.phone && find.contact.wa_message && <p className="note">יותיס לא מצא מספר. העתיקו את ההודעה והדביקו אותה בצ׳אט עם המוכר.</p>}
            <p className="note">
              {find.contact?.address ? "הניווט נפתח ב־Google Maps עם הכתובת שיותיס מצא. כדאי לוודא אותה מול המוכר." : `אין עדיין כתובת מדויקת, אז הניווט מוביל ל${find.city}. כשיותיס ימצא כתובת, הכפתור יוביל אליה.`}
            </p>
            {find.contact && <p className="note">הלוח לא שולח כלום. הפרטים יימחקו כשהפריט יוצא מהלוח, ולכל המאוחר {when(find.contact.expires_at, now)}.</p>}
          </div>
        )}

        <div className="sec">
          <h4>זמינות</h4>
          <p style={{ margin: "0 0 10px" }}>
            {fr.confirmed ? (
              <>
                <span className="fresh ok" style={{ fontSize: 15 }}>
                  אושר זמין ע״י {fr.by}
                </span>{" "}
                · {fr.text}
              </>
            ) : (
              fr.text
            )}
          </p>
          {find.outreach.length > 0 && (
            <ul className="contacts" aria-label="פניות למוכר">
              {find.outreach.map((o, k) => (
                <li key={k}>{outreachLabel(o, members, now)}</li>
              ))}
            </ul>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={!!s.availability_confirmed_at}
              disabled={!s.claimed_by || !can || busy || !active}
              onChange={(e) => act("set_availability", { p_confirmed: e.target.checked }, e.target.checked ? "נשמר: אישרת מול המוכר" : "האישור הוסר")}
            />
            <span>
              אישרתי מול המוכר שזה עדיין זמין
              {!(s.claimed_by && can) && (
                <span className="note" style={{ display: "block" }}>
                  רק מי שעל זה יכול לסמן
                </span>
              )}
            </span>
          </label>
          <p className="note">מודעה פעילה זה לא הוכחה שהפריט זמין. ״אני על זה״ לא שומר את הפריט אצל המוכר.</p>
        </div>

        {(find.condition_note || find.to_check) && (
          <div className="sec">
            {find.condition_note && (
              <>
                <h4>מה רואים בתמונות</h4>
                <p style={{ margin: 0 }}>{find.condition_note}</p>
              </>
            )}
            {find.to_check && (
              <>
                <h4 style={{ marginTop: find.condition_note ? 12 : 0 }}>מה עוד לבדוק</h4>
                <p style={{ margin: 0 }}>{find.to_check}</p>
              </>
            )}
          </div>
        )}

        {(find.condition_score || find.worth_score) && (
          <div className="sec">
            <h4>הציון של יותיס</h4>
            <div className="score">
              {find.condition_score && (
                <>
                  <b>{find.condition_score}/10</b>
                  <span>מצב לפי התמונות: {find.condition_reason}</span>
                </>
              )}
              {find.worth_score && (
                <>
                  <b>{find.worth_score}/10</b>
                  <span>שווה את זה: {find.worth_reason}</span>
                </>
              )}
            </div>
          </div>
        )}

        <div className="sec">
          <h4>פרטים ואיסוף</h4>
          <dl>
            {find.dimensions && (
              <>
                <dt>מידות</dt>
                <dd>{find.dimensions}</dd>
              </>
            )}
            <dt>קטגוריה</dt>
            <dd>{CATEGORY_LABEL[find.category]}</dd>
            {find.brand_model && (
              <>
                <dt>דגם</dt>
                <dd>{find.brand_model}</dd>
              </>
            )}
            {find.age_years != null && (
              <>
                <dt>גיל</dt>
                <dd>{find.age_years === 0 ? "חדש" : `${find.age_years} שנים`}</dd>
              </>
            )}
            {find.floor != null && (
              <>
                <dt>קומה</dt>
                <dd>
                  {find.floor}
                  {find.elevator == null ? "" : find.elevator ? " עם מעלית" : " בלי מעלית"}
                </dd>
              </>
            )}
            {(find.car_fit || find.needs_disassembly) && (
              <>
                <dt>הובלה</dt>
                <dd>{[find.car_fit && CAR_LABEL[find.car_fit], find.needs_disassembly && "צריך לפרק"].filter(Boolean).join(" · ")}</dd>
              </>
            )}
            {find.pickup_note && (
              <>
                <dt>איסוף</dt>
                <dd>{find.pickup_note}</dd>
              </>
            )}
            {dl && (
              <>
                <dt>דדליין</dt>
                <dd>{dl}</dd>
              </>
            )}
            {need && (
              <>
                <dt>צורך</dt>
                <dd>
                  {need.name} ({need.owned}/{need.target})
                </dd>
              </>
            )}
          </dl>
        </div>

        {s.claimed_by && active && (
          <div className="sec">
            <h4>בשביל מי</h4>
            <div className="seg" role="group" aria-label="בשביל מי">
              <button aria-pressed={s.destination === "shared"} disabled={!can || busy} onClick={() => s.destination !== "shared" && act("set_destination", { p_destination: "shared" }, "נשמר: לדירה המשותפת")}>
                לדירה המשותפת
              </button>
              {/* YOTIS (an agent) has no room: its items can only go to the shared flat */}
              {!memberOf(members, s.claimed_by)?.is_agent && (
                <button aria-pressed={s.destination === "room"} disabled={!can || busy} onClick={() => s.destination !== "room" && act("set_destination", { p_destination: "room" }, "נשמר: לחדר")}>
                  {mine ? "לחדר שלי" : `לחדר של ${nameOf(members, s.claimed_by)}`}
                </button>
              )}
            </div>
          </div>
        )}

        {s.claimed_by && can && active && (
          <div className="sec">
            <div className="acts">
              <button className="ghost" disabled={busy} onClick={() => act("set_find_status", { p_status: "collected" }, "סומן כנאסף ועבר לארכיון", true)}>
                נאסף ✓
              </button>
              <button className="ghost" disabled={busy} onClick={() => act("set_find_status", { p_status: "not_relevant" }, "סומן לא רלוונטי ועבר לארכיון", true)}>
                לא רלוונטי
              </button>
              <button className="ghost" disabled={busy} onClick={() => act("release_find", {}, "שוחרר. עכשיו זה פנוי לכולם.")}>
                לשחרר
              </button>
            </div>
            {!mine && <p className="note">בתור מנהל אפשר לתקן גם תפיסה של מישהו אחר.</p>}
          </div>
        )}

        {find.hidden_by_me && active ? (
          <div className="sec">
            <h4>הוסר אצלך</h4>
            <p className="note" style={{ marginTop: 0 }}>הסרת את זה רק מהלוח שלך. השותפים עדיין רואים אותו.</p>
            <button className="ghost" disabled={busy} onClick={() => act("unhide_find_for_me", {}, "חזר ללוח שלך", true)}>
              החזרה ללוח שלי
            </button>
          </div>
        ) : (
          active && (
            <div className="sec">
              <RemoveButton find={find} label onDone={onClose} />
            </div>
          )
        )}

        {me.is_owner && (
          <div className="sec">
            <h4>תיקון (מנהל)</h4>
            {!active && (
              <button className="ghost" disabled={busy} onClick={() => act("set_find_status", { p_status: "active" }, "הוחזר ללוח")}>
                החזרה ללוח
              </button>
            )}
            <label className="fix">
              <span>מי על זה:</span>
              <select
                value={s.claimed_by ?? ""}
                disabled={busy}
                onChange={(e) => act("owner_set_claim", { p_member: e.target.value || null }, "התפיסה עודכנה")}
              >
                <option value="">אף אחד</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>
      <div className="sfoot">
        {active ? <ClaimControl find={find} /> : <span className="meta">{s.status === "collected" ? "נאסף" : "לא רלוונטי"}</span>}
        <ListingLink find={find} />
      </div>
    </>
  );
}
