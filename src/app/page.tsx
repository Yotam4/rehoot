import { Suspense } from "react";
import { connection } from "next/server";
import { Board } from "@/components/board/Board";
import { BoardProvider } from "@/components/board/BoardProvider";
import { BottomNav } from "@/components/BottomNav";
import { PrivateNotice } from "@/components/PrivateNotice";
import { loadBoard } from "@/lib/board/load";
import { currentMember } from "@/lib/session";
import { sessionClient } from "@/lib/supabase/server";
import { ScreenSkeleton } from "@/components/ScreenSkeleton";

export default function Home() {
  return (
    <Suspense fallback={<ScreenSkeleton label="טוען את הלוח" />}>
      <BoardPage />
    </Suspense>
  );
}

async function BoardPage() {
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
          <Board finds={data.finds} capped={data.capped} />
        </BoardProvider>
      </main>
      <BottomNav isOwner={me.member.is_owner} />
    </>
  );
}
