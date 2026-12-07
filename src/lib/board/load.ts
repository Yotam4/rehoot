import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { signPhotoUrls } from "./signedUrls";
import { EMPTY_STATE, MEMBER_COLS, type BoardFind, type Member, type Contact, type Need, type Outreach } from "./types";

export const BOARD_CAP = 200;
const COLS =
  "source_id,title,price_ils,city,area,category,dimensions,condition_note,to_check,pickup_note,car_fit,floor,elevator,needs_disassembly," +
  "condition_score,condition_reason,worth_score,worth_reason,est_new_price_ils,brand_model,age_years,standout,need_key,listing_url,source_site," +
  "listed_at,last_seen_live_at,pickup_deadline,created_at," +
  "find_state(claimed_by,claimed_at,destination,destination_member,status,availability_confirmed_at,confirmed_by)," +
  "find_photos(storage_path,position,origin),find_outreach(member_id,channel,sent_at),find_contacts(phone,wa_message,address,expires_at),find_hides(hidden_at)";

type Row = Omit<BoardFind, "state" | "photos"> & {
  find_state: BoardFind["state"] | BoardFind["state"][] | null;
  find_photos: { storage_path: string; position: number; origin: "yotis" | "member_upload" }[];
  find_outreach: Outreach[] | null;
  find_contacts: Contact | Contact[] | null;
  // RLS returns only the reader's own hide, so any row here means "hidden by me"
  find_hides: { hidden_at: string }[] | null;
};

/** One embedded read (no N+1), one batch of signed URLs, members + needs in parallel. */
export async function loadBoard(sb: SupabaseClient): Promise<{ finds: BoardFind[]; members: Member[]; needs: Need[]; capped: boolean }> {
  const [findsRes, membersRes, needsRes] = await Promise.all([
    sb.from("finds").select(COLS).eq("on_board", true).order("created_at", { ascending: false }).order("source_id").limit(BOARD_CAP + 1),
    sb.from("members").select(MEMBER_COLS).is("revoked_at", null).order("created_at"),
    sb.from("needs").select("key, name, category, status, target, owned"),
  ]);
  if (findsRes.error) throw findsRes.error;
  const rows = (findsRes.data ?? []) as unknown as Row[];
  const capped = rows.length > BOARD_CAP;
  const list = rows.slice(0, BOARD_CAP);

  const paths = list.flatMap((r) => r.find_photos.map((p) => p.storage_path));
  // `paths` came from the member's own RLS read (on-board finds only); the server signs them.
  const urls = paths.length ? await signPhotoUrls(adminClient(), paths) : new Map<string, string>();

  const finds = list.map(({ find_state, find_photos, find_outreach, find_contacts, find_hides, ...f }) => {
    const st = Array.isArray(find_state) ? find_state[0] : find_state;
    return {
      ...f,
      state: st ?? EMPTY_STATE,
      photos: [...find_photos]
        .sort((a, b) => a.position - b.position)
        .flatMap((p) => (urls.has(p.storage_path) ? [{ url: urls.get(p.storage_path)!, origin: p.origin }] : [])),
      outreach: [...(find_outreach ?? [])].sort((a, b) => b.sent_at.localeCompare(a.sent_at)),
      contact: (Array.isArray(find_contacts) ? find_contacts[0] : find_contacts) ?? null,
      hidden_by_me: (find_hides ?? []).length > 0,
    } as BoardFind;
  });
  return { finds, members: (membersRes.data ?? []) as Member[], needs: (needsRes.data ?? []) as Need[], capped };
}
