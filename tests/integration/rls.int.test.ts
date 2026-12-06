import { beforeAll, describe, expect, it } from "vitest";
import { admin, anonUser, anonVisitor, insertFind, memberClient, resetDb, type Member } from "./helpers";

const TABLES = ["board_pulse", "members", "devices", "invites", "finds", "find_photos", "find_state", "needs", "yotis_events"];
const OWNER_ONLY = ["devices", "invites", "yotis_events"];

let owner: Member, dana: Member, shownId: string, hiddenId: string;

beforeAll(async () => {
  await resetDb();
  owner = await memberClient("יותם", { owner: true });
  dana = await memberClient("דנה");
  shownId = await insertFind();
  hiddenId = await insertFind({ on_board: false });
  await admin().from("find_state").insert({ source_id: shownId });
  await admin().from("needs").insert({ key: "bed", name: "מיטה", status: "נדרש" });
  await admin().from("yotis_events").insert({ endpoint: "PUT /finds", outcome: "ok" });
});

describe("no session / anon user without an invite", () => {
  for (const t of TABLES) {
    it(`visitor reads nothing from ${t}`, async () => {
      const { data } = await anonVisitor().from(t).select("*");
      expect(data ?? []).toEqual([]);
    });
    it(`anon user reads nothing from ${t}`, async () => {
      const c = await anonUser();
      const { data } = await c.from(t).select("*");
      expect(data ?? []).toEqual([]);
    });
  }
});

describe("active member", () => {
  it("reads on-board finds only, never a hidden one", async () => {
    const { data } = await dana.client.from("finds").select("source_id");
    const ids = (data ?? []).map((r) => r.source_id);
    expect(ids).toContain(shownId);
    expect(ids).not.toContain(hiddenId);
  });
  it("reads members, find_state and needs", async () => {
    for (const t of ["members", "find_state", "needs"]) {
      const { data } = await dana.client.from(t).select("*");
      expect((data ?? []).length, t).toBeGreaterThan(0);
    }
  });
  for (const t of OWNER_ONLY) {
    it(`reads nothing from owner-only ${t}; the owner does`, async () => {
      const m = await dana.client.from(t).select("*");
      expect(m.data ?? []).toEqual([]);
      const o = await owner.client.from(t).select("*");
      expect((o.data ?? []).length).toBeGreaterThan(0);
    });
  }
  it("cannot write tables directly (42501)", async () => {
    const ins = await dana.client.from("finds").insert({ source_id: "x", title: "x", category: "decor", listing_url: "https://a", source_site: "a", yotis_updated_at: new Date().toISOString() });
    expect(ins.error?.code).toBe("42501");
    const upd = await dana.client.from("find_state").update({ claimed_by: dana.memberId }).eq("source_id", shownId);
    expect(upd.error?.code).toBe("42501");
    const ownerUpd = await owner.client.from("members").update({ display_name: "x" }).eq("id", dana.memberId);
    expect(ownerUpd.error?.code).toBe("42501");
  });
});

describe("revocation", () => {
  it("a revoked device reads nothing", async () => {
    const m = await memberClient("רון");
    expect(((await m.client.from("finds").select("source_id")).data ?? []).length).toBeGreaterThan(0);
    await admin().from("devices").update({ revoked_at: new Date().toISOString() }).eq("auth_user_id", m.userId);
    expect((await m.client.from("finds").select("source_id")).data ?? []).toEqual([]);
  });
  it("a revoked member reads nothing", async () => {
    const m = await memberClient("נועה");
    await admin().from("members").update({ revoked_at: new Date().toISOString() }).eq("id", m.memberId);
    for (const t of ["finds", "members", "needs"]) {
      expect((await m.client.from(t).select("*")).data ?? [], t).toEqual([]);
    }
  });
});

describe("board_pulse", () => {
  it("members read it, strangers don't; a hide bumps it", async () => {
    const before = (await dana.client.from("board_pulse").select("at").single()).data!.at;
    expect((await anonVisitor().from("board_pulse").select("at")).data ?? []).toEqual([]);
    expect(((await (await anonUser()).from("board_pulse").select("at")).data ?? [])).toEqual([]);
    await admin().from("finds").update({ on_board: false }).eq("source_id", shownId);
    const after = (await dana.client.from("board_pulse").select("at").single()).data!.at;
    expect(new Date(after).getTime()).toBeGreaterThan(new Date(before).getTime());
    await admin().from("finds").update({ on_board: true }).eq("source_id", shownId);
  });
});
