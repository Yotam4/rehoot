import { beforeEach, describe, expect, it } from "vitest";
import { admin, anonUser, insertFind, memberClient, resetDb, setLocalEnv } from "./helpers";

const KEY = setLocalEnv();
const route = await import("@/app/api/yotis/finds/[sourceId]/outreach/route");
const { loadBoard } = await import("@/lib/board/load");

const ctx = (id: string) => ({ params: Promise.resolve({ sourceId: id }) });
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
let seq = 0;
const body = (o: Record<string, unknown> = {}) => ({ channel: "agora", sent_at: minsAgo(2), idempotency_key: `msg-${Date.now()}-${seq++}`, ...o });
const post = async (id: string, b: unknown, key: string | null = KEY) => {
  const res = await route.POST(
    new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(b) }),
    ctx(id),
  );
  return { status: res.status, body: await res.json() };
};
const state = async (id: string) => (await admin().from("find_state").select("claimed_by, availability_confirmed_at").eq("source_id", id).maybeSingle()).data;
const yotisId = async () => (await admin().from("members").select("id").eq("is_agent", true).single()).data!.id as string;
const outreachRows = async () => (await admin().from("find_outreach").select("source_id, channel, member_id")).data ?? [];

beforeEach(resetDb);

describe("POST /finds/{id}/outreach", () => {
  it("a wrong key is 401 and records nothing", async () => {
    const id = await insertFind();
    expect((await post(id, body(), "wrong-key-wrong-key-wrong")).status).toBe(401);
    expect(await outreachRows()).toEqual([]);
  });

  it("on a free find: records channel + time, and YOTIS takes it (never marks it available)", async () => {
    const id = await insertFind();
    const r = await post(id, body({ channel: "whatsapp" }));
    expect(r).toEqual({ status: 200, body: { outcome: "ok", source_id: id, claim: "yotis" } });
    const y = await yotisId();
    expect(await state(id)).toEqual({ claimed_by: y, availability_confirmed_at: null });
    expect(await outreachRows()).toEqual([{ source_id: id, channel: "whatsapp", member_id: y }]);
  });

  it("the board shows YOTIS as a person and the contact on the find", async () => {
    const m = await memberClient("דנה");
    const id = await insertFind();
    const sent = minsAgo(3);
    await post(id, body({ sent_at: sent }));
    const b = await loadBoard(m.client);
    const yotis = b.members.find((x) => x.is_agent)!;
    expect(yotis).toMatchObject({ display_name: "YOTIS", is_owner: false, is_agent: true });
    const f = b.finds.find((x) => x.source_id === id)!;
    expect(f.state.claimed_by).toBe(yotis.id);
    expect(f.outreach).toEqual([{ member_id: yotis.id, channel: "agora", sent_at: expect.any(String) }]);
    expect(new Date(f.outreach[0].sent_at).getTime()).toBe(new Date(sent).getTime());
  });

  it("the same idempotency key twice is one record (duplicate)", async () => {
    const id = await insertFind();
    const b = body();
    expect((await post(id, b)).body.outcome).toBe("ok");
    expect((await post(id, b)).body).toMatchObject({ outcome: "duplicate", claim: "yotis" });
    expect(await outreachRows()).toHaveLength(1);
  });

  it("two sends of one key at the same moment still make one record", async () => {
    const id = await insertFind();
    const b = body();
    const rs = await Promise.all([post(id, b), post(id, b), post(id, b)]);
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(rs.map((r) => r.body.outcome).sort()).toEqual(["duplicate", "duplicate", "ok"]);
    expect(await outreachRows()).toHaveLength(1);
  });

  it("a key reused for another find is 409", async () => {
    const [a, c] = [await insertFind(), await insertFind()];
    const b = body();
    await post(a, b);
    expect(await post(c, b)).toEqual({ status: 409, body: { error: "key_reused" } });
    expect(await outreachRows()).toHaveLength(1);
  });

  it("a roommate's claim is kept; the contact is still recorded", async () => {
    const m = await memberClient("דנה");
    const id = await insertFind();
    expect((await m.client.rpc("claim_find", { p_source_id: id })).error).toBeNull();
    expect((await post(id, body())).body).toMatchObject({ outcome: "ok", claim: "member" });
    expect((await state(id))!.claimed_by).toBe(m.memberId);
    expect(await outreachRows()).toHaveLength(1);
  });

  it("once YOTIS holds it, a roommate's claim says YOTIS has it", async () => {
    const m = await memberClient("דנה");
    const id = await insertFind();
    await post(id, body());
    const { error } = await m.client.rpc("claim_find", { p_source_id: id });
    expect(error).toMatchObject({ message: "already_claimed", details: "YOTIS" });
  });

  it("refuses message text, a phone, a seller name or a chat link: no such fields", async () => {
    const id = await insertFind();
    for (const extra of [{ message: "היי, עוד רלוונטי?" }, { phone: "0521234567" }, { seller_name: "משה" }, { chat_url: "https://wa.me/972521234567" }]) {
      const r = await post(id, body(extra));
      expect(r.status).toBe(400);
      expect(r.body.error).toBe("invalid");
    }
    expect(await outreachRows()).toEqual([]);
    expect(await state(id)).toBeNull();
  });

  it("refuses a bad channel, a future time, a stale time and a bad key", async () => {
    const id = await insertFind();
    expect((await post(id, body({ channel: "sms" }))).status).toBe(400);
    expect((await post(id, body({ sent_at: new Date(Date.now() + 3_600_000).toISOString() }))).body.field).toBe("sent_at");
    expect((await post(id, body({ sent_at: minsAgo(8 * 24 * 60) }))).body.field).toBe("sent_at");
    expect((await post(id, body({ sent_at: "2026-12-07T10:00:00" }))).body.field).toBe("sent_at");
    expect((await post(id, body({ idempotency_key: "short" }))).body.field).toBe("idempotency_key");
    expect(await outreachRows()).toEqual([]);
  });

  it("an unknown or hidden find is 404 and nothing is written", async () => {
    expect((await post("nope", body())).status).toBe(404);
    const id = await insertFind({ on_board: false });
    expect((await post(id, body())).status).toBe(404);
    expect(await outreachRows()).toEqual([]);
    expect(await state(id)).toBeNull();
  });

  it("revoking YOTIS on the owner page turns the endpoint off (403)", async () => {
    const o = await memberClient("יותם", { owner: true });
    await post(await insertFind(), body());
    expect((await o.client.rpc("owner_revoke_member", { p_member: await yotisId() })).error).toBeNull();
    expect(await post(await insertFind(), body())).toEqual({ status: 403, body: { error: "yotis_revoked" } });
    expect(await outreachRows()).toHaveLength(1);
  });
});

describe("writers and readers", () => {
  it("roommates and visitors cannot call the RPC or write the table; visitors cannot read it", async () => {
    const m = await memberClient("דנה");
    const id = await insertFind();
    const args = { p_source_id: id, p_channel: "agora", p_sent_at: minsAgo(1), p_key: "abcdefgh-1" };
    expect((await m.client.rpc("yotis_record_outreach", args)).error?.code).toBe("42501");
    expect((await m.client.from("find_outreach").insert({ source_id: id, member_id: m.memberId, channel: "agora", sent_at: minsAgo(1), idempotency_key: "abcdefgh-2" })).error).not.toBeNull();
    await post(id, body());
    expect((await m.client.from("find_outreach").select("id")).data).toHaveLength(1);
    expect((await (await anonUser()).from("find_outreach").select("id")).data ?? []).toEqual([]);
  });

  it("YOTIS can never get a sign-in: an invite or device for its row is refused", async () => {
    const o = await memberClient("יותם", { owner: true });
    await post(await insertFind(), body());
    const y = await yotisId();
    expect((await o.client.rpc("owner_create_invite", { p_member: y })).error?.message).toBe("agent_cannot_sign_in");
    const u = await anonUser();
    const { data } = await u.auth.getUser();
    expect((await admin().from("devices").insert({ auth_user_id: data.user!.id, member_id: y })).error?.message).toBe("agent_cannot_sign_in");
  });
});
