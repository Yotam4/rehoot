import { describe, expect, it } from "vitest";
import { normalizeIlPhone } from "./phone";

describe("normalizeIlPhone", () => {
  it("accepts the common Israeli spellings", () => {
    for (const s of ["054-1234567", "0541234567", "054 123 4567", "054־123־4567", "+972541234567", "+972 54-123-4567", "00972541234567", "972541234567", "+972 (0)54 123 4567", "‏054-1234567", "٠٥٤١٢٣٤٥٦٧"])
      expect(normalizeIlPhone(s), s).toBe("+972541234567");
    expect(normalizeIlPhone("03-6123456")).toBe("+97236123456");
    expect(normalizeIlPhone("077-1234567")).toBe("+972771234567");
  });
  it("refuses anything that is not an Israeli phone", () => {
    for (const s of ["", "054123456", "05412345678", "+1 212 555 0100", "1234567890", "054-1234567 ext 3", "wa.me/972541234567", "טל 0541234567", "+97254+1234567", "06-1234567"])
      expect(normalizeIlPhone(s), s).toBeNull();
  });
});
