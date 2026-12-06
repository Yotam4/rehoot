"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";
import type { BoardFind, Member, Need } from "@/lib/board/types";
import { Ctx, type BoardCtx } from "./context";
import { FindSheet } from "./FindSheet";
import { PhotoViewer, type ViewerState } from "./PhotoViewer";

/**
 * The one shell every finds screen (board, pickup) sits in: shared context, the detail sheet,
 * the photo viewer and the realtime refresh. Screens render only their own list.
 */
export function BoardProvider({ finds, members, needs, me, nowIso, children }: { finds: BoardFind[]; members: Member[]; needs: Need[]; me: Member; nowIso: string; children: React.ReactNode }) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ViewerState>(null);
  const now = useMemo(() => new Date(nowIso), [nowIso]);

  // Realtime: the board_pulse row bumps once per write to finds/claims/photos (incl. a hide, which
  // RLS would hide from a row subscription) → one debounced server refresh (never a storm).
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 400);
  }, [router]);
  useEffect(() => {
    const sb = browserClient();
    const ch = sb.channel("finds-live");
    ch.on("postgres_changes", { event: "UPDATE", schema: "public", table: "board_pulse" }, refresh);
    // A rejoin doesn't replay what was missed while the socket was down (phone asleep, network
    // switch), and the server `now` gets old: catch up on every re-subscribe after the first, and
    // whenever the tab becomes visible again.
    let joined = false;
    ch.subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      if (joined) refresh();
      joined = true;
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refresh);
      sb.removeChannel(ch);
    };
  }, [refresh]);

  // A find that left the board while its sheet was open (hidden by YOTIS): close it and say so.
  const openFind = openId ? (finds.find((f) => f.source_id === openId) ?? null) : null;
  const lostOpen = !!openId && !openFind;
  useEffect(() => {
    if (!lostOpen) return;
    toast("המציאה הזאת כבר לא בלוח");
    const t = setTimeout(() => setOpenId(null), 0);
    return () => clearTimeout(t);
  }, [lostOpen]);

  const ctx: BoardCtx = useMemo(
    () => ({ me, members, needs, now, refresh, open: setOpenId, view: (id, index, from) => setViewer({ id, index, from }) }),
    [me, members, needs, now, refresh],
  );
  const closeSheet = useCallback(() => setOpenId(null), []);
  const closeViewer = useCallback(() => setViewer(null), []);
  const viewerFind = viewer ? (finds.find((f) => f.source_id === viewer.id) ?? null) : null;

  return (
    <Ctx.Provider value={ctx}>
      {/* the screen behind the sheet: made inert while it is open (FindSheet) */}
      <div data-behind-sheet="" style={{ display: "contents" }}>
        {children}
      </div>
      <FindSheet find={openFind} onClose={closeSheet} />
      <PhotoViewer find={viewerFind} state={viewer} onClose={closeViewer} />
    </Ctx.Provider>
  );
}
