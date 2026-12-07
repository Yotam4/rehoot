import { beforeEach, describe, expect, it } from "vitest";
import { admin, anonUser, insertFind, memberClient, resetDb, setLocalEnv } from "./helpers";

const KEY = setLocalEnv();
const contactRoute = await import("@/app/api/yotis/finds/[sourceId]/contact/route");
const findRoute = await import("@/app/api/yotis/finds/[sourceId]/route");
const health = await import("@/app/api/health/route");
const { loadBoard } = await import("@/lib/board/load");

const ctx = (id: string) => ({ params: Promise.resolve({ sourceId: id }) });
const req = (method: string, body?: unknown, key: string | null = KEY) =>
  new Request("http://x/api", { method, headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
const putContact = async (id: string, b: unknown, key: string | null = KEY) => {
  const res = await contactRoute.PUT(req("PUT", b, key), ctx(id));
  return { status: res.status, body: await res.json() };
};
const putFind = async (id: string, b: unknown) => {
  const res = await findRoute.PUT(req("PUT", b), ctx(id));
  return { status: res.status, body: await res.json() };
};
const stored = async (id: string) => (await admin().from("find_contacts").select("phone, wa_message").eq("source_id", id).maybeSingle()).data;
const storedAddr = async (id: string) => (await admin().from("find_contacts").select("address").eq("source_id", id).maybeSingle()).data?.address ?? null;
const at = (min: number) => new Date(Date.UTC(2026, 11, 7, 10, min)).toISOString();
const find = (o: Record<string, unknown> = {}) => ({ title: "ספה (דוגמה)", category: "living", listing_url: "https://www.agora.co.il/toGet.asp?id=9", source_site: "agora", yotis_updated_at: at(0), ...o });
const DRAFT = "היי, ראיתי את הספה באגורה. היא עדיין זמינה? אפשר לאסוף השבוע.";

beforeEach(resetDb);

describe("PUT /finds/{id}/contact", () => {
  it("a wrong key is 401 and stores nothing", async () => {
    const id = await insertFind();
    expect((await putContact(id, { phone: "054-1234567" }, "wrong-key-wrong-key-wrong")).status).toBe(401);
    expect(await stored(id)).toBeNull();
  });

  it("stores a normalized number + the draft; members see it, visitors don't", async () => {
    const m = await memberClient("דנה");
    const id = await insertFind();
    const r = await putContact(id, { phone: "054-123-4567", whatsapp_message: DRAFT });
    expect(r).toEqual({ status: 200, body: { outcome: "ok", source_id: id, has_phone: true, has_message: true, has_address: false } });
    expect(JSON.stringify(r.body)).not.toMatch(/541234567/);
    expect(await stored(id)).toEqual({ phone: "+972541234567", wa_message: DRAFT });
    const f = (await loadBoard(m.client)).finds.find((x) => x.source_id === id)!;
    expect(f.contact).toMatchObject({ phone: "+972541234567", wa_message: DRAFT });
    expect((await (await anonUser()).from("find_contacts").select("phone")).data ?? []).toEqual([]);
  });

  it("either part may be empty; both empty clears it", async () => {
    const id = await insertFind();
    await putContact(id, { whatsapp_message: DRAFT });
    expect(await stored(id)).toEqual({ phone: null, wa_message: DRAFT });
    await putContact(id, { phone: "+972 3 612 3456" });
    expect(await stored(id)).toEqual({ phone: "+97236123456", wa_message: null });
    expect((await putContact(id, { phone: "", whatsapp_message: null })).body.outcome).toBe("cleared");
    expect(await stored(id)).toBeNull();
    await putContact(id, { phone: "0541234567" });
    expect((await (await contactRoute.DELETE(req("DELETE"), ctx(id))).json()).outcome).toBe("cleared");
    expect(await stored(id)).toBeNull();
  });

  it("refuses a non-Israeli or broken number, without echoing it", async () => {
    const id = await insertFind();
    for (const phone of ["+1 212 555 0100", "99999", "wa.me/972599999999"]) {
      const r = await putContact(id, { phone });
      expect(r.status).toBe(400);
      expect(r.body.field).toBe("phone");
      expect(JSON.stringify(r.body)).not.toContain(phone);
    }
    expect(await stored(id)).toBeNull();
  });

  it("the draft still passes the privacy guard: no other number, chat link, address or email", async () => {
    const id = await insertFind();
    for (const [msg, kind] of [["תתקשר ל־052-7654321", "phone"], ["https://wa.me/972527654321", "chat_link"], ["אני ברחוב הרצל 12", "street"], ["dana@example.com", "email"]] as const) {
      const r = await putContact(id, { phone: "054-1234567", whatsapp_message: msg });
      expect(r).toEqual({ status: 400, body: { error: "private_data", field: "whatsapp_message", kind } });
    }
    expect(await stored(id)).toBeNull();
  });

  it("refuses unknown fields; 404 for an unknown or hidden find; 409 for an archived one", async () => {
    const id = await insertFind();
    expect((await putContact(id, { phone: "054-1234567", seller_name: "משה" })).status).toBe(400);
    expect((await putContact("nope", { phone: "054-1234567" })).status).toBe(404);
    expect((await putContact(await insertFind({ on_board: false }), { phone: "054-1234567" })).status).toBe(404);
    const m = await memberClient("דנה");
    await m.client.rpc("claim_find", { p_source_id: id });
    await m.client.rpc("set_find_status", { p_source_id: id, p_status: "collected" });
    expect(await putContact(id, { phone: "054-1234567" })).toEqual({ status: 409, body: { error: "not_active" } });
  });

  it("the number and digits never reach the event log", async () => {
    const id = await insertFind();
    await putContact(id, { phone: "054-1234567", whatsapp_message: DRAFT });
    await putContact(id, { phone: "+1 212 555 0100" });
    const ev = JSON.stringify((await admin().from("yotis_events").select("*")).data);
    expect(ev).not.toMatch(/1234567|2125550100|972541234567/);
  });
});

describe("pickup address", () => {
  it("stored alone or with the rest; members see it; replacing without it removes it", async () => {
    const m = await memberClient("דנה");
    const id = await insertFind();
    const r = await putContact(id, { address: "רחוב הרצל 12, רחובות" });
    expect(r.body).toMatchObject({ outcome: "ok", has_address: true, has_phone: false });
    expect(JSON.stringify(r.body)).not.toContain("הרצל");
    expect(await storedAddr(id)).toBe("רחוב הרצל 12, רחובות");
    expect((await loadBoard(m.client)).finds.find((x) => x.source_id === id)!.contact).toMatchObject({ address: "רחוב הרצל 12, רחובות", phone: null });
    await putContact(id, { phone: "054-1234567" });
    expect(await storedAddr(id)).toBeNull();
    expect((await putContact(id, { address: null })).body).toMatchObject({ outcome: "cleared" });
  });

  it("still no phone, chat link, email or URL in it; too short is refused", async () => {
    const id = await insertFind();
    for (const [address, kind] of [["הרצל 12, טל 052-7654321", "phone"], ["wa.me/972527654321", "chat_link"], ["dana@example.com", "email"]] as const) {
      expect((await putContact(id, { address })).body).toEqual({ error: "private_data", field: "address", kind });
    }
    expect((await putContact(id, { address: "https://maps.google.com/?q=x" })).body).toMatchObject({ error: "invalid", field: "address" });
    expect((await putContact(id, { address: "תא" })).body).toMatchObject({ error: "invalid", field: "address" });
    expect(await storedAddr(id)).toBeNull();
  });

  it("only in contact: an address anywhere else in the find is still refused; never logged; GET never carries it", async () => {
    expect((await putFind("a1", find({ pickup_note: "איסוף ברחוב הרצל 12" }))).body).toMatchObject({ error: "private_data", field: "pickup_note", kind: "street" });
    expect((await putFind("a2", find({ contact: { address: "רחוב הרצל 12, רחובות" } }))).body).toMatchObject({ outcome: "ok", contact: "ok" });
    expect(await storedAddr("a2")).toBe("רחוב הרצל 12, רחובות");
    expect(JSON.stringify(await (await findRoute.GET(req("GET"), ctx("a2"))).json())).not.toContain("הרצל");
    expect(JSON.stringify((await admin().from("yotis_events").select("*")).data)).not.toContain("הרצל");
  });

  it("leaves with the find", async () => {
    const m = await memberClient("דנה");
    await putFind("a3", find({ contact: { address: "רחוב הרצל 12, רחובות" } }));
    await m.client.rpc("claim_find", { p_source_id: "a3" });
    await m.client.rpc("set_find_status", { p_source_id: "a3", p_status: "collected" });
    expect(await storedAddr("a3")).toBeNull();
  });
});

describe("contact inside the find PUT", () => {
  it("stored with the find; absent keeps it; null clears it; a stale PUT changes nothing", async () => {
    expect((await putFind("c1", find({ contact: { phone: "054-1234567", whatsapp_message: DRAFT } }))).body).toMatchObject({ outcome: "ok", contact: "ok" });
    expect(await stored("c1")).toEqual({ phone: "+972541234567", wa_message: DRAFT });
    await putFind("c1", find({ price_ils: 100, yotis_updated_at: at(1) }));
    expect(await stored("c1")).not.toBeNull();
    expect((await putFind("c1", find({ yotis_updated_at: at(0), contact: { phone: "052-7654321" } }))).body.outcome).toBe("ignored_stale");
    expect((await stored("c1"))!.phone).toBe("+972541234567");
    expect((await putFind("c1", find({ yotis_updated_at: at(2), contact: null }))).body.contact).toBe("cleared");
    expect(await stored("c1")).toBeNull();
  });

  it("a bad contact refuses the whole PUT; a phone anywhere else is still refused", async () => {
    expect((await putFind("c2", find({ contact: { phone: "123" } }))).body).toMatchObject({ error: "invalid", field: "contact.phone" });
    expect((await admin().from("finds").select("source_id").eq("source_id", "c2")).data).toEqual([]);
    expect((await putFind("c3", find({ pickup_note: "לתאם ב־054-1234567", contact: { phone: "054-1234567" } }))).body).toMatchObject({ error: "private_data", field: "pickup_note" });
    expect(await stored("c3")).toBeNull();
  });

  it("GET /finds never carries the contact", async () => {
    await putFind("c4", find({ contact: { phone: "054-1234567" } }));
    const got = await (await findRoute.GET(req("GET"), ctx("c4"))).json();
    expect(JSON.stringify(got)).not.toMatch(/1234567/);
  });
});

describe("retention", () => {
  it("leaving the board deletes it: YOTIS hide, collected, not relevant", async () => {
    const m = await memberClient("דנה");
    for (const leave of ["hide", "collected", "not_relevant"] as const) {
      await resetDb();
      const mm = leave === "hide" ? m : await memberClient("דנה");
      await putFind("r1", find({ contact: { phone: "054-1234567" } }));
      if (leave === "hide") await findRoute.DELETE(new Request(`http://x/api?at=${encodeURIComponent(at(5))}`, { method: "DELETE", headers: { authorization: `Bearer ${KEY}` } }), ctx("r1"));
      else {
        await mm.client.rpc("claim_find", { p_source_id: "r1" });
        expect((await mm.client.rpc("set_find_status", { p_source_id: "r1", p_status: leave })).error).toBeNull();
      }
      expect(await stored("r1"), leave).toBeNull();
    }
  });

  it("after 14 days members can't read it, and the daily cron deletes it", async () => {
    const m = await memberClient("דנה");
    const id = await insertFind();
    await putContact(id, { phone: "054-1234567" });
    await admin().from("find_contacts").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("source_id", id);
    expect((await m.client.from("find_contacts").select("phone")).data).toEqual([]);
    expect((await loadBoard(m.client)).finds.find((x) => x.source_id === id)!.contact).toBeNull();
    process.env.CRON_SECRET = "cron-secret-0123456789abcdef";
    const res = await health.GET(new Request("http://x/api/health", { headers: { authorization: "Bearer cron-secret-0123456789abcdef" } }));
    expect(res.status).toBe(200);
    expect(await stored(id)).toBeNull();
  });

  it("roommates can't write the table or call the writers", async () => {
    const m = await memberClient("דנה");
    const id = await insertFind();
    expect((await m.client.from("find_contacts").insert({ source_id: id, phone: "+972541234567" })).error).not.toBeNull();
    expect((await m.client.rpc("yotis_set_contact", { p_source_id: id, p_phone: "+972541234567", p_message: null, p_address: null })).error?.code).toBe("42501");
    expect((await m.client.rpc("purge_expired_contacts")).error?.code).toBe("42501");
  });
});
