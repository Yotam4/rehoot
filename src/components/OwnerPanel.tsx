"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";
import { when } from "@/lib/board/format";
import type { Member } from "@/lib/board/types";
import { Avatar } from "@/components/Avatar";

export type Device = { auth_user_id: string; member_id: string; created_at: string; revoked_at: string | null };
export type PendingInvite = { id: string; member_id: string | null; expires_at: string };
export type YotisEvent = { id: number; at: string; endpoint: string; source_id: string | null; outcome: string; reason: string | null };

const REASON: Record<string, string> = { bad_key: "מפתח שגוי", bad_json: "גוף לא תקין", too_large: "גדול מדי", not_found: "לא נמצא", bad_source_id: "מזהה לא תקין" };
function reasonLabel(r: string | null) {
  if (!r) return "";
  if (r.startsWith("unknown_field:")) return `שדה לא מוכר: ${r.slice(14)}`;
  if (r.startsWith("invalid:")) return `ערך לא תקין: ${r.slice(8)}`;
  if (r.startsWith("private_data:")) {
    const [, field, kind] = r.split(":");
    return `נראה כמו ${{ phone: "מספר טלפון", chat_link: "קישור לצ׳אט", street: "כתובת", email: "אימייל" }[kind] ?? "מידע פרטי"} ב־${field}`;
  }
  if (r.startsWith("photos:")) return `תמונות: ${r.slice(7)}`;
  return REASON[r] ?? r;
}

export function OwnerPanel({ me, members, devices, invites, events, appUrl, nowIso, sharedToken, hasPin }: { me: Member; members: Member[]; devices: Device[]; invites: PendingInvite[]; events: YotisEvent[]; appUrl: string; nowIso: string; sharedToken: string | null; hasPin: boolean }) {
  const router = useRouter();
  const now = new Date(nowIso);
  const [link, setLink] = useState<{ url: string; label: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const sharedUrl = sharedToken ? `${appUrl}/join/${sharedToken}` : null;

  async function rpc(fn: string, args: Record<string, unknown>) {
    setBusy(true);
    const r = await browserClient().rpc(fn, args);
    setBusy(false);
    return r;
  }
  async function invite(member?: Member) {
    const { data, error } = await rpc("owner_create_invite", member ? { p_member: member.id } : {});
    if (error || !data) return toast("לא הצלחנו ליצור קישור, נסו שוב");
    setLink({ url: `${appUrl}/join/${data}`, label: member ? `קישור למכשיר חדש של ${member.display_name}` : "קישור לשותף חדש" });
    router.refresh();
  }
  async function revoke(kind: "member" | "device" | "invite", id: string) {
    const fn = { member: "owner_revoke_member", device: "owner_revoke_device", invite: "owner_revoke_invite" }[kind];
    const arg = { member: { p_member: id }, device: { p_auth_user: id }, invite: { p_invite: id } }[kind];
    const { error } = await rpc(fn, arg);
    setConfirm(null);
    // the shared link lets anyone with it in by name, so a removed person keeps out only once it changes
    toast(error ? "לא הצלחנו לבטל, נסו שוב" : kind === "member" ? "הגישה בוטלה. כדי שלא ייכנס שוב עם קישור הלוח, צרו קישור חדש." : "הגישה בוטלה");
    router.refresh();
  }
  async function newShared() {
    const { error } = await rpc("owner_shared_link", { p_new: true });
    setConfirm(null);
    toast(error ? "לא הצלחנו ליצור קישור, נסו שוב" : "יש קישור חדש. הקודם כבר לא עובד.");
    router.refresh();
  }
  async function savePin(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4,8}$/.test(pin)) return toast("קוד של 4 עד 8 ספרות");
    const { error } = await rpc("owner_set_pin", { p_pin: pin });
    toast(error ? "לא הצלחנו לשמור, נסו שוב" : "הקוד נשמר");
    if (!error) setPin("");
    router.refresh();
  }
  async function copy(url = link?.url) {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast("הועתק. שלחו אותו בעצמכם.");
    } catch {
      toast("לא הצלחנו להעתיק. סמנו את הקישור והעתיקו ידנית.");
    }
  }

  const lastOk = events.find((e) => e.outcome === "ok");
  const lastNeeds = events.find((e) => e.outcome === "ok" && e.endpoint === "PUT /needs");
  const problems = events.filter((e) => e.outcome !== "ok").slice(0, 20);
  const ConfirmRow = ({ id, onYes, label }: { id: string; onYes: () => void; label: string }) =>
    confirm === id ? (
      <span className="acts">
        <button className="danger" disabled={busy} onClick={onYes}>
          כן, {label}
        </button>
        <button className="ghost" onClick={() => setConfirm(null)}>
          לא
        </button>
      </span>
    ) : (
      <button className="danger" onClick={() => setConfirm(id)}>
        {label}
      </button>
    );

  return (
    <div className="pad">
      <h1 className="pagetitle">ניהול</h1>
      <p className="meta" style={{ marginBottom: 16 }}>
        הזמנות, מכשירים ויותיס. שום דבר לא נשלח אוטומטית.
      </p>

      <div className="box">
        <h3>הקישור של הלוח</h3>
        <p className="meta">אותו קישור לכולם, בלי תאריך תפוגה. מי שנכנס כותב את השם שלו: שם שכבר בלוח ממשיך את אותו אדם בכל מכשיר, שם חדש מצטרף כשותף חדש.</p>
        {sharedUrl ? (
          <>
            <div className="link">{sharedUrl}</div>
            <div className="acts" style={{ marginTop: 8 }}>
              <button className="claim" onClick={() => copy(sharedUrl)}>
                העתקת הקישור
              </button>
              {confirm === "shared" ? (
                <>
                  <button className="danger" disabled={busy} onClick={newShared}>
                    כן, קישור חדש
                  </button>
                  <button className="ghost" onClick={() => setConfirm(null)}>
                    לא
                  </button>
                </>
              ) : (
                <button className="ghost" onClick={() => setConfirm("shared")}>
                  קישור חדש
                </button>
              )}
            </div>
            {confirm === "shared" && <p className="meta">הקישור הנוכחי יפסיק לעבוד מיד. מי שכבר מחובר נשאר מחובר.</p>}
          </>
        ) : (
          <p className="meta">לא הצלחנו לטעון את הקישור. רעננו את העמוד.</p>
        )}
      </div>

      <div className="box">
        <h3>קוד מנהל</h3>
        <p className="meta">{hasPin ? "יש קוד. מי שנכנס עם קישור הלוח בשם שלך צריך אותו." : "עוד אין קוד, ולכן אי אפשר להיכנס בשם שלך עם קישור הלוח."}</p>
        <form className="acts" style={{ marginTop: 8 }} onSubmit={savePin}>
          <input aria-label={hasPin ? "קוד חדש" : "קוד"} type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} placeholder="4 עד 8 ספרות" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} style={{ flex: 1, minWidth: 0 }} />
          <button className="ghost" disabled={busy || pin.length < 4}>
            {hasPin ? "החלפת קוד" : "שמירת קוד"}
          </button>
        </form>
      </div>

      <div className="box">
        <h3>קישור חד־פעמי למכשיר</h3>
        <p className="meta">ליד כל שותף יש &quot;מכשיר חדש&quot;: קישור שעובד פעם אחת, פג תוך 48 שעות, ולא צריך בו שם או קוד.</p>
        {link && (
          <>
            <p className="meta" style={{ margin: "8px 0 0" }}>
              {link.label} · פג בעוד 48 שעות
            </p>
            <div className="link">{link.url}</div>
            <button className="ghost" onClick={() => copy()}>
              העתקה
            </button>
          </>
        )}
        {invites.length > 0 && (
          <div style={{ marginTop: 12 }}>
            {invites.map((i) => (
              <div className="pr" key={i.id}>
                <div className="grow">
                  קישור פתוח{i.member_id ? ` (מכשיר של ${members.find((m) => m.id === i.member_id)?.display_name ?? "שותף"})` : ""}
                  <span>פג {when(i.expires_at, now)}</span>
                </div>
                <ConfirmRow id={`inv-${i.id}`} label="ביטול קישור" onYes={() => revoke("invite", i.id)} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="box">
        <h3>שותפים ומכשירים</h3>
        {members.map((m) => {
          const devs = devices.filter((d) => d.member_id === m.id && !d.revoked_at);
          return (
            <div key={m.id} style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}>
              <div className="pr" style={{ borderTop: 0 }}>
                <Avatar member={m} />
                <div className="grow">
                  {m.display_name}
                  {m.is_owner ? " (מנהל)" : ""}
                  <span>{m.is_agent ? "סוכן, בלי כניסה ללוח. ביטול גישה מכבה את רישום הפניות שלו." : devs.length === 1 ? "מכשיר אחד" : `${devs.length} מכשירים`}</span>
                </div>
                {!m.is_agent && (
                  <button className="ghost" disabled={busy} onClick={() => invite(m)}>
                    מכשיר חדש
                  </button>
                )}
                {m.id !== me.id && <ConfirmRow id={`m-${m.id}`} label="ביטול גישה" onYes={() => revoke("member", m.id)} />}
              </div>
              {m.id !== me.id &&
                devs.length > 1 &&
                devs.map((d, k) => (
                  <div className="pr" key={d.auth_user_id} style={{ paddingInlineStart: 38 }}>
                    <div className="grow">
                      מכשיר {k + 1}
                      <span>נוסף {when(d.created_at, now)}</span>
                    </div>
                    <ConfirmRow id={`d-${d.auth_user_id}`} label="ניתוק" onYes={() => revoke("device", d.auth_user_id)} />
                  </div>
                ))}
            </div>
          );
        })}
      </div>

      <div className="box">
        <h3>יותיס</h3>
        <p style={{ margin: "0 0 8px" }}>
          כתיבה אחרונה שהצליחה: <b>{lastOk ? when(lastOk.at, now) : "עוד לא"}</b>
          {lastNeeds ? ` · רשימת הצרכים עודכנה ${when(lastNeeds.at, now)}` : ""}
        </p>
        {problems.length === 0 && <p className="meta">אין דחיות לאחרונה.</p>}
        {problems.map((e) => (
          <div className="ev" key={e.id}>
            {e.outcome === "rejected" ? <b>נדחה</b> : "התעלמות (עדכון ישן)"} · {when(e.at, now)}
            {e.source_id ? ` · ${e.source_id}` : ""}
            {e.reason ? ` · ${reasonLabel(e.reason)}` : ""}
          </div>
        ))}
      </div>
    </div>
  );
}
