import { describe, expect, it } from "vitest";
import { isYotis } from "./auth";

const KEY = "k".repeat(32);
const req = (h?: string) => new Request("http://x", { headers: h ? { authorization: h } : {} });

describe("isYotis", () => {
  it("right key", () => expect(isYotis(req(`Bearer ${KEY}`), KEY)).toBe(true));
  it("wrong key, missing header, other scheme", () => {
    expect(isYotis(req(`Bearer ${KEY}x`), KEY)).toBe(false);
    expect(isYotis(req(), KEY)).toBe(false);
    expect(isYotis(req(`Basic ${KEY}`), KEY)).toBe(false);
  });
  it("unset or short env key lets nobody in", () => {
    expect(isYotis(req("Bearer "), "")).toBe(false);
    expect(isYotis(req("Bearer short"), "short")).toBe(false);
  });
});
