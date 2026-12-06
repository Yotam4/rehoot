import { Suspense } from "react";
import { connection } from "next/server";
import { Board } from "@/components/board/Board";
import { BoardProvider } from "@/components/board/BoardProvider";
import { BottomNav } from "@/components/BottomNav";
import { PrivateNotice } from "@/components/PrivateNotice";
import { loadBoard } from "@/lib/board/load";
import { currentMember } from "@/lib/session";

export default function Home() {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <BoardPage />
    </Suspense>
  );
}

async function BoardPage() {
  await connection();
  const me = await currentMember();
  if (!me) return <PrivateNotice />;
  const data = await loadBoard(me.sb);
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

function BoardSkeleton() {
  return (
    <main className="app" aria-busy="true" aria-label="טוען את הלוח">
      <div className="top" style={{ paddingBottom: 12 }}>
        <div className="brand">
          <h1>מציאות לדירה</h1>
        </div>
      </div>
      <div className="feed">
        <div className="skel" />
        <div className="skel" />
      </div>
    </main>
  );
}
