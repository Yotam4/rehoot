import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { admin, memberClient, resetDb, setLocalEnv } from "./helpers";

const KEY = setLocalEnv();
const finds = await import("@/app/api/yotis/finds/[sourceId]/route");
const needs = await import("@/app/api/yotis/needs/route");

const MARKER = "PRIVATE-MARKER-7f3a";
const logs: string[] = [];
const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
  vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" "))),
);
afterAll(() => spies.forEach((s) => s.mockRestore()));

const ctx = (id: string) => ({ params: Promise.resolve({ sourceId: id }) });
const req = (method: string, body?: unknown, key: string | null = KEY, url = "http://x/api") =>
  new Request(url, { method, headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
const ts = (min: number) => new Date(Date.UTC(2026, 11, 6, 10, min)).toISOString();
const find = (o: Record<string, unknown> = {}) => ({ title: "ספה תלת (דוגמה)", category: "living", price_ils: 600, listing_url: "https://www.agora.co.il/toGet.asp?id=9", source_site: "agora", yotis_updated_at: ts(0), ...o });
const put = async (id: string, body: unknown, key: string | null = KEY) => {
  const res = await finds.PUT(req("PUT", body, key), ctx(id));
  return { status: res.status, body: await res.json(), text: "" };
};
const row = async (id: string) => (await admin().from("finds").select("*").eq("source_id", id).maybeSingle()).data;

beforeEach(resetDb);

describe("auth", () => {
  it("no key or a wrong key → 401, nothing stored", async () => {
    expect((await put("a1", find(), null)).status).toBe(401);
    expect((await put("a1", find(), "wrong-key-wrong-key-wrong")).status).toBe(401);
    expect(await row("a1")).toBeNull();
  });
});

describe("PUT/GET/DELETE", () => {
  it("stores, reads back, and updates in place on a later timestamp", async () => {
    expect((await put("a2", find())).body).toMatchObject({ outcome: "ok" });
    const got = await finds.GET(req("GET"), ctx("a2"));
    expect((await got.json()).price_ils).toBe(600);
    expect((await put("a2", find({ price_ils: 450, yotis_updated_at: ts(5) }))).body.outcome).toBe("ok");
    expect((await admin().from("finds").select("price_ils").eq("source_id", "a2")).data).toEqual([{ price_ils: 450 }]);
  });

  it("an older or equal timestamp is ignored_stale and changes nothing", async () => {
    await put("a3", find({ yotis_updated_at: ts(5) }));
    expect((await put("a3", find({ price_ils: 1, yotis_updated_at: ts(1) }))).body.outcome).toBe("ignored_stale");
    expect((await put("a3", find({ price_ils: 1, yotis_updated_at: ts(5) }))).body.outcome).toBe("ignored_stale");
    expect((await row("a3"))!.price_ils).toBe(600);
  });

  it("YOTIS updates never touch a claim; hide + re-show keeps the claim", async () => {
    await put("a4", find());
    const dana = await memberClient("דנה");
    await dana.client.rpc("claim_find", { p_source_id: "a4" });
    await put("a4", find({ price_ils: 500, yotis_updated_at: ts(2) }));
    const del = await finds.DELETE(req("DELETE", undefined, KEY, `http://x/api?at=${ts(3)}`), ctx("a4"));
    expect((await del.json()).outcome).toBe("ok");
    expect((await dana.client.from("finds").select("source_id")).data).toEqual([]);
    await put("a4", find({ on_board: true, yotis_updated_at: ts(4) }));
    expect((await dana.client.from("finds").select("source_id")).data).toEqual([{ source_id: "a4" }]);
    expect((await admin().from("find_state").select("claimed_by").eq("source_id", "a4").single()).data!.claimed_by).toBe(dana.memberId);
  });

  it("DELETE of an unknown find → 404", async () => {
    expect((await finds.DELETE(req("DELETE"), ctx("nope"))).status).toBe(404);
  });
});

describe("refusals", () => {
  it("an unknown field → 400 unknown_field:address, 0 rows", async () => {
    const r = await put("b1", find({ address: "הרצל 12" }));
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("address");
    expect(await row("b1")).toBeNull();
    const ev = (await admin().from("yotis_events").select("reason")).data!.map((e) => e.reason);
    expect(ev).toContain("unknown_field:address");
  });

  it("a phone in a note → 400 private_data", async () => {
    const r = await put("b2", find({ condition_note: "להתקשר 052-1234567" }));
    expect(r).toMatchObject({ status: 400, body: { error: "private_data", field: "condition_note", kind: "phone" } });
    expect(await row("b2")).toBeNull();
  });

  it("a private marker never lands in a response, an event, a table or a log", async () => {
    const bodies = [
      find({ condition_note: `${MARKER} 052-1234567` }),
      find({ category: MARKER }),
      find({ [MARKER]: "x" }),
      find({ seller_phone: MARKER }),
    ];
    const out: string[] = [];
    for (const [i, b] of bodies.entries()) out.push(JSON.stringify((await put(`m${i}`, b)).body));
    expect(out.join("\n")).not.toContain(MARKER);
    const tables = ["finds", "yotis_events", "needs", "find_photos", "find_state"];
    for (const t of tables) expect(JSON.stringify((await admin().from(t).select("*")).data), t).not.toContain(MARKER);
    expect(logs.join("\n")).not.toContain(MARKER);
  });

  it("a malformed JSON body → 400", async () => {
    const res = await finds.PUT(new Request("http://x", { method: "PUT", headers: { authorization: `Bearer ${KEY}` }, body: "{" }), ctx("b3"));
    expect(res.status).toBe(400);
  });
});

describe("needs", () => {
  it("replaces the whole set, refuses הערות and duplicates", async () => {
    const r1 = await needs.PUT(req("PUT", { needs: [{ key: "bed", name: "מיטה", status: "נדרש" }, { key: "fridge", name: "מקרר", status: "הושלם", owned: 1 }] }));
    expect((await r1.json()).count).toBe(2);
    await needs.PUT(req("PUT", { needs: [{ key: "sofa", name: "ספה", status: "נדרש" }] }));
    expect((await admin().from("needs").select("key")).data).toEqual([{ key: "sofa" }]);
    expect((await needs.PUT(req("PUT", { needs: [{ key: "a", name: "א", status: "נדרש", notes: "x" }] }))).status).toBe(400);
    expect((await needs.PUT(req("PUT", { needs: [{ key: "a", name: "א", status: "נדרש" }, { key: "a", name: "ב", status: "נדרש" }] }))).status).toBe(400);
  });
});

describe("photos via PUT (base64)", () => {
  it("stores WebP in the private bucket; members sign URLs; strangers get nothing", async () => {
    const png = (await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#3a6" } }).png().toBuffer()).toString("base64");
    const r = await put("p1", find({ photos: [{ data: png }, { url: "https://evil.com/x.jpg" }] }));
    expect(r.body).toMatchObject({ outcome: "ok", photos_saved: 1, warnings: ["host_not_allowed"] });
    const { data: ph } = await admin().from("find_photos").select("storage_path, origin");
    expect(ph).toHaveLength(1);
    expect(ph![0].storage_path).toMatch(/\.webp$/);
    const dana = await memberClient("דנה");
    const signed = await dana.client.storage.from("photos").createSignedUrl(ph![0].storage_path, 60);
    expect(signed.error).toBeNull();
    const img = await fetch(signed.data!.signedUrl);
    expect(img.headers.get("content-type")).toContain("image/webp");
    const { anonUser, anonVisitor } = await import("./helpers");
    expect((await (await anonUser()).storage.from("photos").createSignedUrl(ph![0].storage_path, 60)).error).not.toBeNull();
    expect((await anonVisitor().storage.from("photos").download(ph![0].storage_path)).error).not.toBeNull();
  });

  it("member uploads keep their slot; YOTIS fills the rest", async () => {
    await put("p2", find());
    const m = await memberClient("רון");
    await admin().rpc("photos_add_member", { p_source_id: "p2", p_path: "p2/m1.webp", p_member: m.memberId });
    const dropped = await admin().rpc("photos_replace_yotis", { p_source_id: "p2", p_paths: ["a.webp", "b.webp", "c.webp", "d.webp"] });
    expect(dropped.data).toEqual(["d.webp"]);
    const { data } = await admin().from("find_photos").select("storage_path, position, origin").eq("source_id", "p2").order("position");
    expect(data!.map((d) => d.storage_path)).toEqual(["a.webp", "b.webp", "c.webp", "p2/m1.webp"]);
    expect((await admin().rpc("photos_add_member", { p_source_id: "p2", p_path: "x.webp", p_member: m.memberId })).error?.message).toBe("photos_full");
  });

  it("an expired signed URL returns no bytes", async () => {
    const png = (await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).png().toBuffer()).toString("base64");
    await put("p3", find({ photos: [{ data: png }] }));
    const path = (await admin().from("find_photos").select("storage_path").single()).data!.storage_path;
    const dana = await memberClient("דנה");
    const s = await dana.client.storage.from("photos").createSignedUrl(path, 1);
    await new Promise((r) => setTimeout(r, 2500));
    expect((await fetch(s.data!.signedUrl)).ok).toBe(false);
  });
});
