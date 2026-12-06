import { describe, expect, it } from "vitest";
import { findPii, scanText } from "./piiGuard";

describe("caught", () => {
  it.each([
    ["052-1234567", "phone"],
    ["+972 52 123 4567", "phone"],
    ["0521234567", "phone"],
    ["03-6123456", "phone"],
    ["להתקשר 054 123 45 67 אחרי 5", "phone"],
    ["chat.whatsapp.com/abc", "chat_link"],
    ["https://wa.me/972500000000", "chat_link"],
    ["t.me/foo", "chat_link"],
    ["רחוב הרצל 12", "street"],
    ["רח׳ דיזנגוף 100", "street"],
    ["שד' רוטשילד 5", "street"],
    ["איסוף מרחוב בן יהודה 12, תל אביב", "street"],
    ["12 Herzl Street", "street"],
    ["seller@example.com", "email"],
  ])("%s → %s", (text, kind) => {
    expect(scanText("f", text)?.kind).toBe(kind);
  });
});

describe("not caught (no false positives)", () => {
  it.each(["200×90×85 ס״מ", "קומה 3 בלי מעלית", "דגם RT45, 6 שנים", "מחיר ₪600", "רוחב 160, עומק 200", "איסוף מתל אביב, באזור הצפון", "4 כיסאות ב־2026"])(
    "%s",
    (text) => expect(scanText("f", text)).toBeNull(),
  );
});

describe("findPii", () => {
  it("scans every string field, names the field", () => {
    expect(findPii({ title: "ספה", pickup_note: "נא להתקשר 0521234567" })).toEqual({ field: "pickup_note", kind: "phone" });
  });
  it("refuses a chat host as listing_url but ignores a normal listing", () => {
    expect(findPii({ listing_url: "https://wa.me/123" })?.kind).toBe("chat_link");
    expect(findPii({ listing_url: "https://www.agora.co.il/toGet.asp?id=0521234567" })).toBeNull();
  });
});
