import { beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, anonUser, makeInvite, memberClient, resetDb } from "./helpers";

beforeEach(resetDb);

type Owner = Awaited<ReturnType<typeof memberClient>>;
const ownerWithLink = async (pin?: string) => {
  const owner = await memberClient("יותם", { owner: true });
  const { data: token, error } = await owner.client.rpc("owner_shared_link");
  expect(error).toBeNull();
  if (pin) expect((await owner.client.rpc("owner_set_pin", { p_pin: pin })).error).toBeNull();
  return { owner, token: token as string };
};
const join = async (c: SupabaseClient, token: string, name: string, pin?: string) => c.rpc("join_board", { p_token: token, p_name: name, p_pin: pin ?? null });
const myMember = async (c: SupabaseClient) => (await c.rpc("current_member_id")).data as string | null;
const activeMembers = async () => (await admin().from("members").select("id, display_name").is("revoked_at", null).eq("is_agent", false)).data ?? [];

describe("the shared link", () => {
  it("the same name on any number of phones is the same person; a new name is a new person", async () => {
    const { token } = await ownerWithLink("4444");
    const [a, b, c] = await Promise.all([anonUser(), anonUser(), anonUser()]);
    expect((await join(a, token, "נועה")).data).toEqual({ status: "ok", new: true });
    expect((await join(b, token, "  נועה ")).data).toEqual({ status: "ok", new: false });
    expect((await join(c, token, "נוֹעַם")).data).toEqual({ status: "ok", new: true });
    expect(await myMember(a)).toBe(await myMember(b));
    expect(await myMember(c)).not.toBe(await myMember(a));
    expect((await activeMembers()).map((m) => m.display_name).sort()).toEqual(["יותם", "נוֹעַם", "נועה"].sort());
    // both phones read the board
    expect((await b.from("members").select("id")).data!.length).toBe(3);
  });

  it("matching ignores case and extra spaces", async () => {
    const { token } = await ownerWithLink();
    const [a, b] = await Promise.all([anonUser(), anonUser()]);
    await join(a, token, "Dana  Levi");
    expect((await join(b, token, "dana levi")).data).toEqual({ status: "ok", new: false });
    expect(await myMember(a)).toBe(await myMember(b));
  });

  it("the link stays the same until the owner makes a new one; then the old one is dead", async () => {
    const { owner, token } = await ownerWithLink();
    expect((await owner.client.rpc("owner_shared_link")).data).toBe(token);
    const { data: fresh } = await owner.client.rpc("owner_shared_link", { p_new: true });
    expect(fresh).not.toBe(token);
    expect((await join(await anonUser(), token, "נועה")).error?.message).toBe("invite_invalid");
    expect((await join(await anonUser(), fresh as string, "נועה")).data).toMatchObject({ status: "ok" });
  });

  it("only the owner can see or change the link and the PIN; nobody reads the tables", async () => {
    const { token } = await ownerWithLink();
    const r = await anonUser();
    await join(r, token, "נועה");
    expect((await r.rpc("owner_shared_link")).error?.code).toBe("42501");
    expect((await r.rpc("owner_set_pin", { p_pin: "1234" })).error?.code).toBe("42501");
    expect((await r.rpc("owner_has_pin")).data).toBe(false);
    expect((await r.from("shared_links").select("token")).data ?? []).toEqual([]);
    expect((await r.from("owner_pins").select("pin_hash")).data ?? []).toEqual([]);
  });

  it("a bad name, YOTIS's name and a full board are refused", async () => {
    const { token } = await ownerWithLink();
    expect((await join(await anonUser(), token, "   ")).error?.message).toBe("name_invalid");
    expect((await join(await anonUser(), token, "x".repeat(31))).error?.message).toBe("name_invalid");
    expect((await join(await anonUser(), token, "yotis")).error?.message).toBe("name_taken");
    for (let i = 2; i <= 8; i++) expect((await join(await anonUser(), token, `שותף ${i}`)).error).toBeNull();
    expect((await join(await anonUser(), token, "תשיעי")).error?.message).toBe("board_full");
    // someone already on the board still gets in on a new phone
    expect((await join(await anonUser(), token, "שותף 3")).data).toMatchObject({ status: "ok", new: false });
  });

  it("two phones joining the same new name at once end up as one person", async () => {
    const { token } = await ownerWithLink();
    const [a, b] = await Promise.all([anonUser(), anonUser()]);
    const res = await Promise.all([join(a, token, "רון"), join(b, token, "רון")]);
    expect(res.map((r) => r.error)).toEqual([null, null]);
    expect(await myMember(a)).toBe(await myMember(b));
    expect((await activeMembers()).filter((m) => m.display_name === "רון")).toHaveLength(1);
  });

  it("a removed person's name starts a new person (the owner rotates the link to keep them out)", async () => {
    const { owner, token } = await ownerWithLink();
    const a = await anonUser();
    await join(a, token, "נועה");
    const old = await myMember(a);
    await owner.client.rpc("owner_revoke_member", { p_member: old });
    expect(await myMember(a)).toBeNull();
    const b = await anonUser();
    expect((await join(b, token, "נועה")).data).toMatchObject({ status: "ok", new: true });
    expect(await myMember(b)).not.toBe(old);
  });
});

describe("the owner's name needs the PIN", () => {
  let owner: Owner;
  let token: string;
  beforeEach(async () => ({ owner, token } = await ownerWithLink("4444")));

  it("asks for it, refuses a wrong one, accepts the right one", async () => {
    const c = await anonUser();
    expect((await join(c, token, "יותם")).data).toEqual({ status: "pin_required" });
    expect(await myMember(c)).toBeNull();
    expect((await join(c, token, "יותם", "1111")).data).toEqual({ status: "pin_wrong" });
    expect(await myMember(c)).toBeNull();
    expect((await join(c, token, "יותם", "4444")).data).toEqual({ status: "ok", new: false });
    expect(await myMember(c)).toBe(owner.memberId);
    // this phone is now the owner: it sees the owner tools
    expect((await c.rpc("owner_shared_link")).data).toBe(token);
  });

  it("five misses lock the name for 15 minutes, even with the right PIN; a success resets the count", async () => {
    const c = await anonUser();
    for (let i = 0; i < 4; i++) expect((await join(c, token, "יותם", "0000")).data).toEqual({ status: "pin_wrong" });
    expect((await join(c, token, "יותם", "4444")).data).toMatchObject({ status: "ok" });
    const d = await anonUser();
    for (let i = 0; i < 5; i++) expect((await join(d, token, "יותם", "0000")).data).toEqual({ status: "pin_wrong" });
    expect((await join(d, token, "יותם", "4444")).data).toEqual({ status: "pin_locked" });
    expect(await myMember(d)).toBeNull();
    const lock = (await admin().from("owner_pins").select("locked_until").single()).data!.locked_until as string;
    expect(new Date(lock).getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
  });

  it("the PIN is stored hashed, never as typed; changing it works and resets a lock", async () => {
    const row = (await admin().from("owner_pins").select("pin_hash").single()).data!;
    expect(row.pin_hash).not.toContain("4444");
    expect(row.pin_hash).toMatch(/^\$2[aby]\$/);
    expect((await owner.client.rpc("owner_set_pin", { p_pin: "12a4" })).error?.message).toBe("pin_invalid");
    expect((await owner.client.rpc("owner_set_pin", { p_pin: "123" })).error?.message).toBe("pin_invalid");
    await admin().from("owner_pins").update({ locked_until: new Date(Date.now() + 600_000).toISOString() }).eq("member_id", owner.memberId);
    expect((await owner.client.rpc("owner_set_pin", { p_pin: "987654" })).error).toBeNull();
    expect((await owner.client.rpc("owner_has_pin")).data).toBe(true);
    expect((await join(await anonUser(), token, "יותם", "4444")).data).toEqual({ status: "pin_wrong" });
    expect((await join(await anonUser(), token, "יותם", "987654")).data).toMatchObject({ status: "ok" });
  });

  it("with no PIN set the owner's name can't be used from the link at all", async () => {
    await admin().from("owner_pins").delete().eq("member_id", owner.memberId);
    expect((await join(await anonUser(), token, "יותם", "4444")).data).toEqual({ status: "pin_not_set" });
  });
});

describe("single-use links still work through join_board", () => {
  it("a device link for a person and the first owner link", async () => {
    const { owner } = await ownerWithLink();
    const dev = await makeInvite({ memberId: owner.memberId });
    const c = await anonUser();
    expect((await join(c, dev, "")).data).toEqual({ status: "ok" });
    expect(await myMember(c)).toBe(owner.memberId);
    expect((await join(await anonUser(), dev, "")).error?.message).toBe("invite_invalid");
  });

  it("a new-person invite with a name already on the board is name_taken", async () => {
    await ownerWithLink();
    const inv = await makeInvite();
    expect((await join(await anonUser(), inv, "יותם")).error?.message).toBe("name_taken");
  });
});
