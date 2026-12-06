import { Suspense } from "react";
import { connection } from "next/server";
import { BoardProvider } from "@/components/board/BoardProvider";
import { BottomNav } from "@/components/BottomNav";
import { PickupList } from "@/components/PickupList";
import { PrivateNotice } from "@/components/PrivateNotice";
import { loadBoard } from "@/lib/board/load";
import { currentMember } from "@/lib/session";

export default function PickupPage() {
  return (
    <Suspense fallback={<main className="app" aria-busy="true" />}>
      <Pickup />
    </Suspense>
  );
}

async function Pickup() {
  await connection();
  const me = await currentMember();
  if (!me) return <PrivateNotice />;
  const data = await loadBoard(me.sb);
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
