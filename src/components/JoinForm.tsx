"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";

export function JoinForm({ token }: { token: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const sb = browserClient();
      const { data: s } = await sb.auth.getSession();
      if (!s.session) {
        const { error: authErr } = await sb.auth.signInAnonymously();
        if (authErr) throw authErr;
      }
      const { error: rpcErr } = await sb.rpc("redeem_invite", { p_token: token, p_display_name: name });
      if (rpcErr) {
        if (rpcErr.message === "invite_invalid") setError("הקישור הזה כבר לא פעיל. בקשו קישור חדש ממנהל הלוח.");
        else if (rpcErr.message === "name_invalid") setError("צריך שם, עד 30 תווים.");
        else toast.error("משהו לא עבד, נסו שוב");
        return;
      }
      toast.success(`ברוכים הבאים, ${name.trim()}`);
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
      <input id="nm" autoComplete="given-name" maxLength={30} placeholder="למשל: נועה" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "join-err" : undefined} />
      {error && (
        <p id="join-err" role="alert" className="note" style={{ color: "var(--warn)", fontSize: 15 }}>
          {error}
        </p>
      )}
      <button className="claim" disabled={busy || !name.trim()}>
        {busy ? "נכנסים…" : "כניסה ללוח"}
      </button>
      <p className="small">השם הזה הוא מה ששאר השותפים יראו. נשארים מחוברים במכשיר הזה.</p>
    </form>
  );
}
