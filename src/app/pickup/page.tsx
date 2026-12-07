import { Suspense } from "react";
import { connection } from "next/server";
import { BoardProvider } from "@/components/board/BoardProvider";
import { BottomNav } from "@/components/BottomNav";
import { PickupList } from "@/components/PickupList";
import { PrivateNotice } from "@/components/PrivateNotice";
import { loadBoard } from "@/lib/board/load";
import { currentMember } from "@/lib/session";
import { sessionClient } from "@/lib/supabase/server";
import { ScreenSkeleton } from "@/components/ScreenSkeleton";

export default function PickupPage() {
  return (
    <Suspense fallback={<ScreenSkeleton label="טוען את סבב האיסוף" />}>
      <Pickup />
    </Suspense>
  );
}

async function Pickup() {
  await connection();
  // The gate and the board in one parallel round trip. A visitor without a session reads as `anon`,
  // which has no grant on finds, so the board read fails for them: only a member's failure is real.
  const sb = await sessionClient();
  const [me, board] = await Promise.all([currentMember(sb), loadBoard(sb).then((d) => ({ d }), (e: unknown) => ({ e }))]);
  if (!me) return <PrivateNotice />;
  if ("e" in board) throw board.e;
  const data = board.d;
  return (
    <>
      <main className="app">
        <BoardProvider finds={data.finds} members={data.members} needs={data.needs} me={me.member} nowIso={new Date().toISOString()}>
          <PickupList finds={data.finds} />
        </BoardProvider>
      </main>
      <BottomNav isOwner={me.member.is_owner} />
    </>
  );
}
