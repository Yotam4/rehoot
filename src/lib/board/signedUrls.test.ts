import { beforeEach, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clearSignedUrlCache, REUSE_MIN_LEFT_S, SIGN_SECONDS, signPhotoUrls } from "./signedUrls";

let calls: string[][] = [];
let n = 0;
const sb = {
  storage: { from: () => ({ createSignedUrls: async (paths: string[]) => (calls.push(paths), { data: paths.map((path) => ({ path, signedUrl: `u/${path}?t=${n++}`, error: null })) }) }) },
} as unknown as SupabaseClient;

beforeEach(() => {
  calls = [];
  clearSignedUrlCache();
});

it("a refresh reuses the same URL (the browser cache keeps the photo) and signs only new paths", async () => {
  const t0 = 1_000_000;
  const a = await signPhotoUrls(sb, ["a", "b"], t0);
  const b = await signPhotoUrls(sb, ["a", "b", "c"], t0 + 60_000);
  expect(b.get("a")).toBe(a.get("a"));
  expect(calls).toEqual([["a", "b"], ["c"]]);
});

it("re-signs once less than REUSE_MIN_LEFT_S is left, so a shown URL never expires mid-view", async () => {
  const t0 = 1_000_000;
  const a = await signPhotoUrls(sb, ["a"], t0);
  const almost = t0 + (SIGN_SECONDS - REUSE_MIN_LEFT_S) * 1000;
  expect((await signPhotoUrls(sb, ["a"], almost - 1)).get("a")).toBe(a.get("a"));
  expect((await signPhotoUrls(sb, ["a"], almost)).get("a")).not.toBe(a.get("a"));
});
