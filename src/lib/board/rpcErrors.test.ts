import { expect, it } from "vitest";
import { rpcMessage } from "./rpcErrors";

it("names the winner of a claim race, falls back safely", () => {
  expect(rpcMessage({ message: "already_claimed", details: "נועה" })).toBe("נועה כבר על זה");
  expect(rpcMessage({ message: "already_claimed" })).toBe("מישהו כבר על זה");
  expect(rpcMessage({ message: "boom" })).toBe("משהו לא עבד, נסו שוב");
  expect(rpcMessage(null)).toBe("משהו לא עבד, נסו שוב");
});

// The producer is SQL (`raise exception '<code>'`), the consumer is this switch: pin every code the
// board's RPCs can raise, read from the migrations, so a renamed code can't fall to the generic text.
it("maps every code the board's RPCs raise (read from the migrations)", async () => {
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync(new URL("../../../supabase/migrations/20261206100100_rpcs.sql", import.meta.url), "utf8");
  const boardFns = ["_ensure_state", "claim_find", "_can_edit", "release_find", "set_find_status", "set_destination", "set_availability", "owner_set_claim"];
  const codes = new Set<string>();
  for (const fn of boardFns) {
    const body = sql.split(`function public.${fn}(`)[1]?.split("end $$;")[0];
    expect(body, fn).toBeTruthy();
    for (const m of body!.matchAll(/raise exception '([a-z_]+)'/g)) codes.add(m[1]);
  }
  expect(codes.size).toBeGreaterThanOrEqual(6);
  for (const c of codes) expect(rpcMessage({ message: c }), c).not.toBe("משהו לא עבד, נסו שוב");
});
