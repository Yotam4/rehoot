import { beforeEach, describe, expect, it } from "vitest";
import { admin, anonUser, hashToken, insertFind, makeInvite, memberClient, resetDb } from "./helpers";

beforeEach(resetDb);

const used = async (token: string) =>
  (await admin().from("invites").select("used_at").eq("token_hash", hashToken(token)).single()).data?.used_at;

describe("redeem_invite", () => {
  it("returns the member and the device can read", async () => {
    const token = await makeInvite();
    const c = await anonUser();
    const { data, error } = await c.rpc("redeem_invite", { p_token: token, p_display_name: "  דנה " });
    expect(error).toBeNull();
    const me = await c.from("members").select("id, display_name");
    expect(me.data).toEqual([{ id: data, display_name: "דנה" }]);
  });

  it("works once: a second redeem is invite_invalid", async () => {
    const token = await makeInvite();
    await (await anonUser()).rpc("redeem_invite", { p_token: token, p_display_name: "א" });
    const { error } = await (await anonUser()).rpc("redeem_invite", { p_token: token, p_display_name: "ב" });
    expect(error?.message).toBe("invite_invalid");
  });

  it("two redeems at once: exactly one wins", async () => {
    const token = await makeInvite();
    const [a, b] = await Promise.all([anonUser(), anonUser()]);
    const res = await Promise.all([
      a.rpc("redeem_invite", { p_token: token, p_display_name: "א" }),
      b.rpc("redeem_invite", { p_token: token, p_display_name: "ב" }),
    ]);
    expect(res.filter((r) => !r.error)).toHaveLength(1);
    expect((await admin().from("members").select("id")).data).toHaveLength(1);
  });

  it("expired, revoked and unknown tokens are invalid", async () => {
    const expired = await makeInvite({ expiresInSec: -60 });
    const revoked = await makeInvite();
    await admin().from("invites").update({ revoked_at: new Date().toISOString() }).eq("token_hash", hashToken(revoked));
    for (const t of [expired, revoked, "nope"]) {
      const { error } = await (await anonUser()).rpc("redeem_invite", { p_token: t, p_display_name: "א" });
      expect(error?.message).toBe("invite_invalid");
    }
  });

  it("a replacement invite for a revoked member is invalid", async () => {
    const m = await memberClient("רון");
    await admin().from("members").update({ revoked_at: new Date().toISOString() }).eq("id", m.memberId);
    const token = await makeInvite({ memberId: m.memberId });
    const { error } = await (await anonUser()).rpc("redeem_invite", { p_token: token, p_display_name: "" });
    expect(error?.message).toBe("invite_invalid");
  });

  it("a replacement invite adds a second device to the same member", async () => {
    const m = await memberClient("רון");
    const token = await makeInvite({ memberId: m.memberId });
    const phone2 = await anonUser();
    const { data } = await phone2.rpc("redeem_invite", { p_token: token, p_display_name: "" });
    expect(data).toBe(m.memberId);
    expect((await admin().from("devices").select("auth_user_id").eq("member_id", m.memberId)).data).toHaveLength(2);
  });

  it("bad names are refused and the invite stays unused", async () => {
    for (const name of ["", "   ", "א".repeat(31)]) {
      const token = await makeInvite();
      const { error } = await (await anonUser()).rpc("redeem_invite", { p_token: token, p_display_name: name });
      expect(error?.message, JSON.stringify(name)).toBe("name_invalid");
      expect(await used(token)).toBeNull();
    }
  });

  it("a visitor with no session cannot redeem", async () => {
    const { anonVisitor } = await import("./helpers");
    const { error } = await anonVisitor().rpc("redeem_invite", { p_token: await makeInvite(), p_display_name: "א" });
    expect(error).not.toBeNull();
  });
});

describe("owner invite management", () => {
  it("the owner creates an invite that works; only its hash is stored", async () => {
    const o = await memberClient("יותם", { owner: true });
    const { data: token, error } = await o.client.rpc("owner_create_invite", {});
    expect(error).toBeNull();
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    const rows = (await admin().from("invites").select("token_hash")).data!.map((r) => r.token_hash);
    expect(rows).toContain(hashToken(token as string));
    expect(rows).not.toContain(token);
    const { error: e2 } = await (await anonUser()).rpc("redeem_invite", { p_token: token, p_display_name: "חדש" });
    expect(e2).toBeNull();
  });

  it("a non-owner cannot create invites or revoke", async () => {
    const m = await memberClient("דנה");
    expect((await m.client.rpc("owner_create_invite", {})).error?.message).toBe("forbidden");
    expect((await m.client.rpc("owner_revoke_member", { p_member: m.memberId })).error?.message).toBe("forbidden");
  });

  it("the owner revokes a member: their device loses access and open invites die", async () => {
    const o = await memberClient("יותם", { owner: true });
    const m = await memberClient("דנה");
    const pending = await makeInvite({ memberId: m.memberId });
    expect((await o.client.rpc("owner_revoke_member", { p_member: m.memberId })).error).toBeNull();
    expect((await m.client.from("members").select("id")).data ?? []).toEqual([]);
    const { error } = await (await anonUser()).rpc("redeem_invite", { p_token: pending, p_display_name: "" });
    expect(error?.message).toBe("invite_invalid");
  });

  it("revoking a member puts their open claims back on the board; archived history stays", async () => {
    const o = await memberClient("יותם", { owner: true });
    const m = await memberClient("דנה");
    const open = await insertFind();
    const done = await insertFind();
    await m.client.rpc("claim_find", { p_source_id: open });
    await m.client.rpc("claim_find", { p_source_id: done });
    await m.client.rpc("set_find_status", { p_source_id: done, p_status: "collected" });
    await o.client.rpc("owner_revoke_member", { p_member: m.memberId });
    const st = async (id: string) => (await admin().from("find_state").select("claimed_by, status").eq("source_id", id).single()).data;
    expect(await st(open)).toEqual({ claimed_by: null, status: "active" });
    expect(await st(done)).toEqual({ claimed_by: m.memberId, status: "collected" });
  });

  it("the owner cannot revoke themselves", async () => {
    const o = await memberClient("יותם", { owner: true });
    expect((await o.client.rpc("owner_revoke_member", { p_member: o.memberId })).error?.message).toBe("cannot_revoke_self");
    expect((await o.client.rpc("owner_revoke_device", { p_auth_user: o.userId })).error?.message).toBe("cannot_revoke_self");
  });

  it("owner_revoke_device cuts one phone", async () => {
    const o = await memberClient("יותם", { owner: true });
    const m = await memberClient("דנה");
    await o.client.rpc("owner_revoke_device", { p_auth_user: m.userId });
    expect((await m.client.from("members").select("id")).data ?? []).toEqual([]);
  });
});

describe("bootstrap_owner_invite", () => {
  it("a signed-in stranger cannot mint the first owner invite on an empty board (review R1 H1)", async () => {
    // no owner exists yet: the only thing that can stop this call is the grant
    const { data, error } = await (await anonUser()).rpc("bootstrap_owner_invite");
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
    expect((await admin().from("invites").select("id")).data).toEqual([]);
  });

  it("service-only, and refused once an owner exists", async () => {
    const { data: token, error } = await admin().rpc("bootstrap_owner_invite");
    expect(error).toBeNull();
    const c = await anonUser();
    await c.rpc("redeem_invite", { p_token: token, p_display_name: "יותם" });
    expect((await c.from("members").select("is_owner")).data).toEqual([{ is_owner: true }]);
    expect((await admin().rpc("bootstrap_owner_invite")).error?.message).toBe("owner_exists");
    expect((await c.rpc("bootstrap_owner_invite")).error).not.toBeNull();
    expect((await (await anonUser()).rpc("bootstrap_owner_invite")).error).not.toBeNull();
  });
});
