import { describe, expect, it } from "vitest";
import { chatHref, telHref, whatsappHref } from "./contact";

const c = (phone: string | null, wa_message: string | null) => ({ phone, wa_message, expires_at: "2026-12-20T00:00:00Z" });

describe("contact links", () => {
  it("WhatsApp to the number with the draft encoded", () => {
    expect(whatsappHref(c("+972541234567", "היי, הספה עוד זמינה? 🙂 & תודה"))).toBe(
      "https://wa.me/972541234567?text=" + encodeURIComponent("היי, הספה עוד זמינה? 🙂 & תודה"),
    );
    expect(whatsappHref(c("+972541234567", null))).toBe("https://wa.me/972541234567");
  });
  it("no number: WhatsApp opens with the draft and asks for the chat; no call link", () => {
    expect(whatsappHref(c(null, "היי"))).toBe("https://wa.me/?text=%D7%94%D7%99%D7%99");
    expect(telHref(c(null, "היי"))).toBeNull();
  });
  it("call link only with a number", () => expect(telHref(c("+97236123456", null))).toBe("tel:+97236123456"));
  it("pickup chat link: the number only, never the draft", () => {
    expect(chatHref(c("+972541234567", "היי"))).toBe("https://wa.me/972541234567");
    expect(chatHref(c(null, "היי"))).toBeNull();
    expect(chatHref(null)).toBeNull();
  });
  it("nothing at all: no links", () => expect(whatsappHref(c(null, null))).toBeNull());
});
