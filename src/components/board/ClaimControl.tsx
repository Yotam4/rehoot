"use client";
import { useState } from "react";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";
import { rpcMessage } from "@/lib/board/rpcErrors";
import { useAwaitServer } from "@/lib/useAwaitServer";
import type { BoardFind } from "@/lib/board/types";
import { Avatar } from "@/components/Avatar";
import { memberOf, nameOf, useBoard } from "./context";

/** "על זה" (short so the contact icons fit beside it), or who has it. Pending state lives on this button only. */
export function ClaimControl({ find }: { find: BoardFind }) {
  const { me, members, refresh } = useBoard();
  const [busy, setBusy] = useState(false);
  const [justClaimed, setJustClaimed] = useState(false);
  const holder = find.state.claimed_by;
  const settle = useAwaitServer(holder);

  if (holder) {
    const mine = holder === me.id;
    return (
      <span className={`taken${mine ? " mine" : ""}${justClaimed ? " morph" : ""}`}>
        <Avatar member={memberOf(members, holder)} size={24} />
        {mine ? "אצלך" : `${nameOf(members, holder)} על זה`}
      </span>
    );
  }

  async function claim(e: React.MouseEvent) {
    e.stopPropagation();
    if (busy || settle.waiting) return;
    setBusy(true);
    const { error } = await browserClient().rpc("claim_find", { p_source_id: find.source_id });
    setBusy(false);
    if (error) toast(rpcMessage(error));
    else {
      settle.hold();
      setJustClaimed(true);
      toast("רשמנו שזה אצלך. זה עדיין לא שמור אצל המוכר.");
    }
    refresh();
  }

  return (
    <button className="claim" onClick={claim} disabled={busy || settle.waiting} aria-busy={busy || settle.waiting}>
      {busy || settle.waiting ? "רגע…" : "על זה"}
    </button>
  );
}
