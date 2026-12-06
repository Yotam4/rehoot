import { expect, it } from "vitest";
import { rpcMessage } from "./rpcErrors";

it("names the winner of a claim race, falls back safely", () => {
  expect(rpcMessage({ message: "already_claimed", details: "נועה" })).toBe("נועה כבר על זה");
  expect(rpcMessage({ message: "already_claimed" })).toBe("מישהו כבר על זה");
  expect(rpcMessage({ message: "boom" })).toBe("משהו לא עבד, נסו שוב");
  expect(rpcMessage(null)).toBe("משהו לא עבד, נסו שוב");
});
