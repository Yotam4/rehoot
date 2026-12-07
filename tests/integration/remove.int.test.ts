import { beforeEach, describe, expect, it } from "vitest";
import { admin, anonUser, insertFind, memberClient, resetDb } from "./helpers";

beforeEach(resetDb);
const { loadBoard } = await import("@/lib/board/load");
const status = async (id: string) => (await admin().from("find_state").select("status").eq("source_id", id).maybeSingle()).data?.status ?? "active";

describe("remove only for me", () => {
  it("hides it for me on every board read, not for anyone else; undo brings it back", async () => {
    const [a, b] = [await memberClient("דנה"), await memberClient("רון")];
    const id = await insertFind();
    expect((await a.client.rpc("hide_find_for_me", { p_source_id: id })).error).toBeNull();
    expect((await a.client.rpc("hide_find_for_me", { p_source_id: id })).error).toBeNull(); // twice is fine
    expect((await loadBoard(a.client)).finds.find((f) => f.source_id === id)!.hidden_by_me).toBe(true);
    expect((await loadBoard(b.client)).finds.find((f) => f.source_id === id)!.hidden_by_me).toBe(false);
    expect(await status(id)).toBe("active");
    await a.client.rpc("unhide_find_for_me", { p_source_id: id });
    expect((await loadBoard(a.client)).finds.find((f) => f.source_id === id)!.hidden_by_me).toBe(false);
  });

  it("nobody sees another roommate's hides, and nobody writes the table directly", async () => {
    const [a, b] = [await memberClient("דנה"), await memberClient("רון")];
    const id = await insertFind();
    await a.client.rpc("hide_find_for_me", { p_source_id: id });
    expect((await b.client.from("find_hides").select("*")).data).toEqual([]);
    expect((await (await anonUser()).from("find_hides").select("*")).data ?? []).toEqual([]);
    expect((await b.client.from("find_hides").insert({ member_id: a.memberId, source_id: id })).error).not.toBeNull();
    expect((await b.client.from("find_hides").delete().eq("member_id", a.memberId)).error?.code).toBe("42501"); // no delete grant at all
    expect((await admin().from("find_hides").select("member_id")).data).toHaveLength(1);
  });

  it("unknown find, or not a member: refused", async () => {
    const a = await memberClient("דנה");
    expect((await a.client.rpc("hide_find_for_me", { p_source_id: "nope" })).error?.message).toBe("not_found");
    expect((await (await anonUser()).rpc("hide_find_for_me", { p_source_id: await insertFind() })).error).not.toBeNull();
  });
});

describe("remove for everyone", () => {
  it("anyone may remove a free item: it goes to everyone's archive as not relevant", async () => {
    const [a, b] = [await memberClient("דנה"), await memberClient("רון")];
    const id = await insertFind();
    expect((await a.client.rpc("dismiss_find", { p_source_id: id })).error).toBeNull();
    expect(await status(id)).toBe("not_relevant");
    expect((await loadBoard(b.client)).finds.find((f) => f.source_id === id)!.state.status).toBe("not_relevant");
    expect((await a.client.rpc("dismiss_find", { p_source_id: id })).error?.message).toBe("not_active");
  });

  it("a held item: only its holder or the owner; others are told who holds it", async () => {
    const owner = await memberClient("יותם", { owner: true });
    const [a, b] = [await memberClient("דנה"), await memberClient("רון")];
    const [x, y] = [await insertFind(), await insertFind()];
    await a.client.rpc("claim_find", { p_source_id: x });
    await a.client.rpc("claim_find", { p_source_id: y });
    const r = await b.client.rpc("dismiss_find", { p_source_id: x });
    expect(r.error?.message).toBe("held_by_other");
    expect(r.error?.details).toBe("דנה");
    expect(await status(x)).toBe("active");
    expect((await a.client.rpc("dismiss_find", { p_source_id: x })).error).toBeNull();
    expect((await owner.client.rpc("dismiss_find", { p_source_id: y })).error).toBeNull();
    expect([await status(x), await status(y)]).toEqual(["not_relevant", "not_relevant"]);
  });
});
