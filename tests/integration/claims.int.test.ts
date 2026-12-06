import { beforeEach, describe, expect, it } from "vitest";
import { admin, insertFind, memberClient, resetDb, type Member } from "./helpers";

let owner: Member, dana: Member, ron: Member, id: string;
beforeEach(async () => {
  await resetDb();
  owner = await memberClient("יותם", { owner: true });
  dana = await memberClient("דנה");
  ron = await memberClient("רון");
  id = await insertFind();
});
const state = async () => (await admin().from("find_state").select("*").eq("source_id", id).single()).data!;

describe("claim_find", () => {
  it("two claims at once: exactly one wins, the loser learns who (x20)", async () => {
    for (let i = 0; i < 20; i++) {
      const sid = await insertFind();
      const res = await Promise.all([dana.client.rpc("claim_find", { p_source_id: sid }), ron.client.rpc("claim_find", { p_source_id: sid })]);
      const ok = res.filter((r) => !r.error);
      const lost = res.filter((r) => r.error);
      expect(ok).toHaveLength(1);
      expect(lost[0].error).toMatchObject({ code: "P0001", message: "already_claimed" });
      const winner = res[0].error ? "רון" : "דנה";
      expect(lost[0].error!.details).toBe(winner);
    }
  });

  it("a hidden or unknown find is not_found", async () => {
    const hidden = await insertFind({ on_board: false });
    expect((await dana.client.rpc("claim_find", { p_source_id: hidden })).error?.message).toBe("not_found");
    expect((await dana.client.rpc("claim_find", { p_source_id: "nope" })).error?.message).toBe("not_found");
  });

  it("a non-member cannot claim", async () => {
    const { anonUser } = await import("./helpers");
    expect((await (await anonUser()).rpc("claim_find", { p_source_id: id })).error?.message).toBe("not_member");
  });
});

describe("release, status, destination, availability", () => {
  it("only the claimant or the owner can release", async () => {
    await dana.client.rpc("claim_find", { p_source_id: id });
    expect((await ron.client.rpc("release_find", { p_source_id: id })).error?.message).toBe("forbidden");
    expect((await owner.client.rpc("release_find", { p_source_id: id })).error).toBeNull();
    expect((await state()).claimed_by).toBeNull();
  });

  it("no release after collected", async () => {
    await dana.client.rpc("claim_find", { p_source_id: id });
    await dana.client.rpc("set_find_status", { p_source_id: id, p_status: "collected" });
    expect((await dana.client.rpc("release_find", { p_source_id: id })).error?.message).toBe("not_active");
  });

  it("room destination records the claimant", async () => {
    await dana.client.rpc("claim_find", { p_source_id: id });
    await dana.client.rpc("set_destination", { p_source_id: id, p_destination: "room" });
    expect(await state()).toMatchObject({ destination: "room", destination_member: dana.memberId });
    await dana.client.rpc("set_destination", { p_source_id: id, p_destination: "shared" });
    expect(await state()).toMatchObject({ destination: "shared", destination_member: null });
  });

  it("availability stamps and clears", async () => {
    await dana.client.rpc("claim_find", { p_source_id: id });
    await dana.client.rpc("set_availability", { p_source_id: id, p_confirmed: true });
    expect(await state()).toMatchObject({ confirmed_by: dana.memberId });
    expect((await state()).availability_confirmed_at).not.toBeNull();
    await dana.client.rpc("set_availability", { p_source_id: id, p_confirmed: false });
    expect(await state()).toMatchObject({ confirmed_by: null, availability_confirmed_at: null });
  });

  it("only the owner sets a find back to active", async () => {
    await dana.client.rpc("claim_find", { p_source_id: id });
    await dana.client.rpc("set_find_status", { p_source_id: id, p_status: "not_relevant" });
    expect((await dana.client.rpc("set_find_status", { p_source_id: id, p_status: "active" })).error?.message).toBe("forbidden");
    expect((await owner.client.rpc("set_find_status", { p_source_id: id, p_status: "active" })).error).toBeNull();
  });
});

describe("owner_set_claim", () => {
  it("moves a claim and clears the old claimant's details", async () => {
    await dana.client.rpc("claim_find", { p_source_id: id });
    await dana.client.rpc("set_destination", { p_source_id: id, p_destination: "room" });
    await dana.client.rpc("set_availability", { p_source_id: id, p_confirmed: true });
    expect((await owner.client.rpc("owner_set_claim", { p_source_id: id, p_member: ron.memberId })).error).toBeNull();
    expect(await state()).toMatchObject({ claimed_by: ron.memberId, destination: null, destination_member: null, confirmed_by: null });
  });

  it("refuses a revoked member and non-owners", async () => {
    await admin().from("members").update({ revoked_at: new Date().toISOString() }).eq("id", ron.memberId);
    expect((await owner.client.rpc("owner_set_claim", { p_source_id: id, p_member: ron.memberId })).error?.message).toBe("member_invalid");
    expect((await dana.client.rpc("owner_set_claim", { p_source_id: id, p_member: dana.memberId })).error?.message).toBe("forbidden");
  });
});

it("internal helpers are not callable", async () => {
  expect((await dana.client.rpc("_can_edit", { p_source_id: id })).error).not.toBeNull();
  expect((await dana.client.rpc("_ensure_state", { p_source_id: id })).error).not.toBeNull();
});
