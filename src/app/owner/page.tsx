import { Suspense } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import { BottomNav } from "@/components/BottomNav";
import { OwnerPanel, type Device, type PendingInvite, type YotisEvent } from "@/components/OwnerPanel";
import { PrivateNotice } from "@/components/PrivateNotice";
import { MEMBER_COLS, type Member } from "@/lib/board/types";
import { currentMember } from "@/lib/session";
import { ScreenSkeleton } from "@/components/ScreenSkeleton";

export default function OwnerPage() {
  return (
    <Suspense fallback={<ScreenSkeleton label="טוען את הניהול" />}>
      <Owner />
    </Suspense>
  );
}

async function Owner() {
  await connection();
  const me = await currentMember();
  if (!me) return <PrivateNotice />;
  if (!me.member.is_owner) return <PrivateNotice ownerOnly />;
  const nowIso = new Date().toISOString();
  const [m, d, i, e, link, pin] = await Promise.all([
    me.sb.from("members").select(MEMBER_COLS).is("revoked_at", null).order("created_at"),
    me.sb.from("devices").select("auth_user_id, member_id, created_at, revoked_at"),
    me.sb.from("invites").select("id, member_id, expires_at").is("used_at", null).is("revoked_at", null).gt("expires_at", nowIso).order("created_at", { ascending: false }),
    me.sb.from("yotis_events").select("id, at, endpoint, source_id, outcome, reason").order("id", { ascending: false }).limit(100),
    // the board's one shared link (made on the owner's first visit) and whether the owner PIN is set
    me.sb.rpc("owner_shared_link"),
    me.sb.rpc("owner_has_pin"),
  ]);
  const h = await headers();
  const appUrl = process.env.APP_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  return (
    <>
      <main className="app">
        <OwnerPanel
          me={me.member}
          members={(m.data ?? []) as Member[]}
          devices={(d.data ?? []) as Device[]}
          invites={(i.data ?? []) as PendingInvite[]}
          events={(e.data ?? []) as YotisEvent[]}
          appUrl={appUrl.replace(/\/$/, "")}
          nowIso={nowIso}
          sharedToken={typeof link.data === "string" ? link.data : null}
          hasPin={pin.data === true}
        />
      </main>
      <BottomNav isOwner />
    </>
  );
}
