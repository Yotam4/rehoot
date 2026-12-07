"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";

// What join_board can answer or raise, in the words the person reads.
export const JOIN_ERROR: Record<string, string> = {
  invite_invalid: "הקישור הזה כבר לא פעיל. בקשו קישור חדש ממנהל הלוח.",
  name_invalid: "צריך שם, עד 30 תווים.",
  name_taken: "השם הזה תפוס. נסו שם אחר.",
  board_full: "הלוח מלא. דברו עם מנהל הלוח.",
  pin_wrong: "הקוד לא נכון.",
  pin_locked: "יותר מדי ניסיונות. אפשר לנסות שוב בעוד רבע שעה.",
  pin_not_set: "לשם הזה עוד אין קוד מנהל, אז אי אפשר להיכנס בו מכאן. קבעו קוד בעמוד הניהול מהמכשיר שכבר מחובר.",
};

export function JoinForm({ token }: { token: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [needPin, setNeedPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !name.trim() || (needPin && !pin)) return;
    setBusy(true);
    setError(null);
    try {
      const sb = browserClient();
      const { data: s } = await sb.auth.getSession();
      if (!s.session) {
        const { error: authErr } = await sb.auth.signInAnonymously();
        if (authErr) throw authErr;
      }
      const { data, error: rpcErr } = await sb.rpc("join_board", { p_token: token, p_name: name, p_pin: needPin ? pin : null });
      if (rpcErr) {
        if (JOIN_ERROR[rpcErr.message]) setError(JOIN_ERROR[rpcErr.message]);
        else toast.error("משהו לא עבד, נסו שוב");
        return;
      }
      const status = (data as { status: string; new?: boolean }).status;
      if (status === "pin_required") {
        setNeedPin(true);
        return;
      }
      if (status !== "ok") {
        setError(JOIN_ERROR[status] ?? "משהו לא עבד, נסו שוב");
        if (status === "pin_wrong") setPin("");
        return;
      }
      toast.success((data as { new?: boolean }).new === false ? `שוב שלום, ${name.trim()}` : `ברוכים הבאים, ${name.trim()}`);
      router.replace("/");
      router.refresh();
    } catch {
      toast.error("משהו לא עבד, נסו שוב");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="join" onSubmit={submit}>
      <h1>מציאות לדירה</h1>
      <p>הוזמנת ללוח של הדירה. רק השותפים רואים אותו.</p>
      <label htmlFor="nm">איך קוראים לך?</label>
      <input
        id="nm"
        autoComplete="given-name"
        maxLength={30}
        placeholder="למשל: נועה"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          if (needPin) {
            setNeedPin(false);
            setPin("");
            setError(null);
          }
        }}
        aria-invalid={!!error && !needPin}
        aria-describedby={error ? "join-err" : undefined}
      />
      {needPin && (
        <>
          <label htmlFor="pin">קוד המנהל</label>
          <p className="small" style={{ margin: "0 0 6px" }}>
            השם הזה שייך למנהל הלוח, ולכן צריך גם את הקוד שלו.
          </p>
          <input id="pin" type="password" inputMode="numeric" autoComplete="current-password" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} autoFocus aria-invalid={!!error} aria-describedby={error ? "join-err" : undefined} />
        </>
      )}
      {error && (
        <p id="join-err" role="alert" className="note" style={{ color: "var(--warn)", fontSize: 15 }}>
          {error}
        </p>
      )}
      <button className="claim" disabled={busy || !name.trim() || (needPin && !pin)}>
        {busy ? "נכנסים…" : "כניסה ללוח"}
      </button>
      <p className="small">כותבים את אותו השם בכל מכשיר וממשיכים מאותו מקום. זה השם ששאר השותפים יראו.</p>
    </form>
  );
}
