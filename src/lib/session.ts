import "server-only";
import { sessionClient } from "@/lib/supabase/server";
import type { Member } from "@/lib/board/types";

export type Me = { member: Member; sb: Awaited<ReturnType<typeof sessionClient>> };

/** The signed-in roommate, or null (the caller renders <PrivateNotice/>; never redirects with data). */
export async function currentMember(): Promise<Me | null> {
  const sb = await sessionClient();
  const { data: id } = await sb.rpc("current_member_id");
  if (!id) return null;
  const { data } = await sb.from("members").select("id, display_name, is_owner").eq("id", id).maybeSingle();
  return data ? { member: data as Member, sb } : null;
}
