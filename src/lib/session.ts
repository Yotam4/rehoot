import "server-only";
import { sessionClient } from "@/lib/supabase/server";
import type { Member } from "@/lib/board/types";

export type Session = Awaited<ReturnType<typeof sessionClient>>;
export type Me = { member: Member; sb: Session };

/**
 * The signed-in roommate, or null (the caller renders <PrivateNotice/>; never redirects with data).
 * One round trip: the gate's id and the active-member list in parallel. current_member_id() only
 * returns an active member, and an active member can read every active member (members_read).
 */
export async function currentMember(sb?: Session): Promise<Me | null> {
  const client = sb ?? (await sessionClient());
  const [{ data: id }, { data: members }] = await Promise.all([
    client.rpc("current_member_id"),
    client.from("members").select("id, display_name, is_owner").is("revoked_at", null),
  ]);
  if (!id) return null;
  const member = ((members ?? []) as Member[]).find((m) => m.id === id);
  return member ? { member, sb: client } : null;
}
