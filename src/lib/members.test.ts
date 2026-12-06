import { describe, expect, it } from "vitest";
import { initials, memberColor } from "./members";

describe("members", () => {
  it("color is stable per id", () => {
    const id = "0b9a7a52-3c1e-4c55-9d3e-1d7a1a2b3c4d";
    expect(memberColor(id)).toBe(memberColor(id));
    expect(memberColor(id)).toMatch(/^#[0-9a-f]{6}$/);
  });
  it("initials are the first two letters", () => {
    expect(initials("  נועה ")).toBe("נו");
    expect(initials("י")).toBe("י");
  });
});
