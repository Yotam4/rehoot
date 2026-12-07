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
    // review R1 M2: realistic copied formats
    ["(054) 123-4567", "phone"],
    ["03-123-4567", "phone"],
    // review R3: glued prefixes, pair-grouped landlines, other dashes/slash, 00972
    ["טל.054-1234567", "phone"],
    ["Tel.054-1234567", "phone"],
    ["נייד.0541234567", "phone"],
    ["tel.0541234567", "phone"],
    ["מספר.054.123.4567", "phone"],
    ["tel0541234567", "phone"],
    ["WA0541234567", "phone"],
    ["ph054-1234567", "phone"],
    ["tel972541234567", "phone"],
    ["...0541234567", "phone"],
    ["03-61-23-456", "phone"],
    ["02-12-34-567", "phone"],
    ["08-12-34-567", "phone"],
    ["03.61.23.456", "phone"],
    ["מס' 04-12-34-567", "phone"],
    ["054–1234567", "phone"],
    ["054–123–4567", "phone"],
    ["054/1234567", "phone"],
    ["00972541234567", "phone"],
    ["05-41-234567", "phone"],
    ["דגם WM054-1234567", "phone"],
    ["9:00 0541234567", "phone"],
    ["12.12.2024 0541234567", "phone"],
    ["054 12 34 567", "phone"],
    ["טל:0541234567", "phone"],
    // review R4: a number beside the phone, +972(0), other separators and digit sets
    ["מחיר 300 054-1234567", "phone"],
    ["300 (054-1234567)", "phone"],
    ["גובה 45.\n054-1234567", "phone"],
    ["ב-2019 054-1234567", "phone"],
    ["פנוי מ-12/12 054-1234567", "phone"],
    ["קומה 3 / 054-1234567", "phone"],
    ["200x90 054-1234567", "phone"],
    ["1200 0541234567", "phone"],
    ["054-1234567 300 ש״ח", "phone"],
    ["054-1234567 3 כיסאות", "phone"],
    ["0541234567 (2 יח')", "phone"],
    ["+972-(0)54-1234567", "phone"],
    ["+972 (0)54 123 4567", "phone"],
    ["054,1234567", "phone"],
    ["054_123_4567", "phone"],
    ["０５４-１２３４５６７", "phone"],
    ["٠٥٤١٢٣٤٥٦٧", "phone"],
    ["054 – 1234 567", "phone"],
    ["טלפון 054־1234567", "phone"],
    ["054 ־ 123 4567", "phone"],
    ["1.1.2020-054-1234567", "phone"],
    ["אחרי 18:00 בטלפון 054.123.4567", "phone"],
    ["054.123.4567", "phone"],
    ["054 - 1234567", "phone"],
    ["054\u200F-1234567", "phone"],
    ["05\u200B4-123\u200E4567", "phone"],
    ["+972 (54) 123-4567", "phone"],
    ["רח’ הרצל 12", "street"],
    ["messenger.com/t/123456", "chat_link"],
    ["facebook.com/messages/t/123456", "chat_link"],
  ])("%s → %s", (text, kind) => {
    expect(scanText("f", text)?.kind).toBe(kind);
  });
});

describe("not caught (no false positives)", () => {
  it.each(["200×90×85 ס״מ", "קומה 3 בלי מעלית", "דגם RT45, 6 שנים", "מחיר ₪600", "רוחב 160, עומק 200", "איסוף מתל אביב, באזור הצפון", "4 כיסאות ב־2026", "מידות (200) 90.5 - 75", "שנת 2019, 3 מגירות", "₪1,200 (חדש 4,500)", "פורסם 02.12.2024 3 כיסאות", "נבדק 04.12.2024 9:00", "זמין עד 08.12.2026 8 בערב", "04.12.2026 - 7 פריטים", "1972 - 200-100-75", "03-12-2026 9:30", "מידות 200-100-75", "IKEA 103.456.78", "EAN 7290012345678", "גובה 75 ס״מ, 2 מגירות, 1 מדף", "1200-1500 ₪", "200/90/45", "2019-2024", "3 4 5 6 7 8 9 0 1", "160-200 0 נזקים", "IKEA 802.454.73", "מחיר 1,200,000", "03-12-26", "1200־1500 ש״ח"])(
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
    expect(findPii({ listing_url: "https://www.facebook.com/messages/t/123456" })?.kind).toBe("chat_link");
    expect(findPii({ listing_url: "https://www.facebook.com/marketplace/item/123456" })).toBeNull();
    expect(findPii({ listing_url: "https://market.me/item/1" })).toBeNull();
  });
});
