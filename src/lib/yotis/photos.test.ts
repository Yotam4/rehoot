import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { decodeBase64, fetchImage, toWebp } from "./photos";

const hosts = new Set(["cdn.agora.co.il"]);
const png = (w = 2000, h = 1500) => sharp({ create: { width: w, height: h, channels: 3, background: "#c33" } }).png().toBuffer();
const fake = (res: Response) => (async () => res) as unknown as typeof fetch;

describe("fetchImage", () => {
  it("refuses hosts off the allowlist, incl. a suffix trick, http, ports and userinfo", async () => {
    for (const u of ["https://evil.com/a.jpg", "https://cdn.agora.co.il.evil.com/a.jpg", "http://cdn.agora.co.il/a.jpg", "https://cdn.agora.co.il:8443/a.jpg", "https://x@cdn.agora.co.il/a.jpg"]) {
      expect(await fetchImage(u, hosts, fake(new Response("x")))).toEqual({ ok: false, warning: "host_not_allowed" });
    }
  });
  it("blocks redirects, non-images and big files", async () => {
    const u = "https://cdn.agora.co.il/a.jpg";
    expect(await fetchImage(u, hosts, fake(new Response(null, { status: 302, headers: { location: "https://evil.com" } })))).toMatchObject({ warning: "redirect_blocked" });
    expect(await fetchImage(u, hosts, fake(new Response("<html>", { headers: { "content-type": "text/html" } })))).toMatchObject({ warning: "not_image" });
    const big = new Uint8Array(6 * 1024 * 1024);
    expect(await fetchImage(u, hosts, fake(new Response(big, { headers: { "content-type": "image/jpeg" } })))).toMatchObject({ warning: "too_large" });
  });
  it("returns the bytes of a valid image", async () => {
    const buf = await png(10, 10);
    const got = await fetchImage("https://cdn.agora.co.il/a.png", hosts, fake(new Response(new Uint8Array(buf), { headers: { "content-type": "image/png" } })));
    expect(got.ok).toBe(true);
  });
});

describe("toWebp / decodeBase64", () => {
  it("re-encodes to WebP within 1200px", async () => {
    const out = await toWebp(await png());
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width!, meta.height!)).toBe(1200);
  });
  it("rejects garbage", async () => {
    await expect(toWebp(Buffer.from("not an image"))).rejects.toThrow();
    expect(decodeBase64("!!!")).toMatchObject({ ok: false });
  });
});
