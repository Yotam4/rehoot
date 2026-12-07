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

export function OwnerPanel({ me, members, devices, invites, events, appUrl, nowIso }: { me: Member; members: Member[]; devices: Device[]; invites: PendingInvite[]; events: YotisEvent[]; appUrl: string; nowIso: string }) {
  const router = useRouter();
  const now = new Date(nowIso);
  const [link, setLink] = useState<{ url: string; label: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    toast(error ? "לא הצלחנו לבטל, נסו שוב" : "הגישה בוטלה");
    router.refresh();
  }
  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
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
        <h3>הזמנה חדשה</h3>
        <p className="meta">הקישור מוצג פעם אחת, עובד פעם אחת, ופג תוך 48 שעות.</p>
        {link && (
          <>
            <p className="meta" style={{ margin: "8px 0 0" }}>
              {link.label} · פג בעוד 48 שעות
            </p>
            <div className="link">{link.url}</div>
            <button className="ghost" onClick={copy}>
              העתקה
            </button>
          </>
        )}
        <div className="acts" style={{ marginTop: 8 }}>
          <button className="claim" disabled={busy} onClick={() => invite()}>
            יצירת קישור לשותף חדש
          </button>
        </div>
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
