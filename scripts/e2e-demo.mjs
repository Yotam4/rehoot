// Two-roommate walkthrough against the LOCAL app (npm run dev + npm run seed:local).
// Usage: node --env-file=.env.local scripts/e2e-demo.mjs [screenshot-dir]
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // preinstalled globally; never installed here
import { createClient } from "@supabase/supabase-js";

const BASE = process.env.APP_URL ?? "http://127.0.0.1:3000";
const OUT = process.argv[2] ?? "/tmp";
const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!sbUrl?.startsWith("http://127.0.0.1") || !BASE.startsWith("http://127.0.0.1")) throw new Error("local only");
const admin = createClient(sbUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const KEY = process.env.YOTIS_API_KEY;

let fails = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` (${extra})` : ""}`);
  if (!ok) fails++;
};
const invite = async (owner = false) => {
  const token = randomBytes(24).toString("hex");
  const { error } = await admin.from("invites").insert({ token_hash: createHash("sha256").update(token).digest("hex"), is_owner_invite: owner, expires_at: new Date(Date.now() + 3600e3).toISOString() });
  if (error) throw error;
  return token;
};
const yotis = (id, body, method = "PUT") =>
  fetch(`${BASE}/api/yotis/finds/${id}`, { method, headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());

// clean slate for people (finds stay from the seed)
// its own finds too: they carry timestamps a few minutes ahead, so a quick rerun would read as stale
await admin.from("finds").delete().like("source_id", "e2e-%");
await admin.from("finds").delete().like("source_id", "dbg-%");
await admin.from("find_outreach").delete().neq("source_id", "");
await admin.from("find_contacts").delete().neq("source_id", "");
await admin.from("find_hides").delete().neq("source_id", "");
await admin.from("find_state").delete().neq("source_id", "");
await admin.from("invites").delete().neq("id", "00000000-0000-0000-0000-000000000000");
await admin.from("shared_links").delete().neq("token", "");
await admin.from("devices").delete().neq("member_id", "00000000-0000-0000-0000-000000000000");
await admin.from("members").delete().neq("id", "00000000-0000-0000-0000-000000000000");

const browser = await chromium.launch();
const ctxOpts = { viewport: { width: 360, height: 800 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" };
const [ya, no] = await Promise.all([browser.newContext(ctxOpts), browser.newContext(ctxOpts)]);
const Y = await ya.newPage();
const N = await no.newPage();
const shot = (p, name) => p.screenshot({ path: `${OUT}/${name}.png` });

async function join(page, token, name) {
  await page.goto(`${BASE}/join/${token}`);
  await page.getByLabel("איך קוראים לך?").fill(name);
  await page.getByRole("button", { name: "כניסה ללוח" }).click();
  await page.waitForURL(`${BASE}/`);
  await page.locator(".bar").waitFor();
}

// 0. no session → private notice, no data
const anon = await (await browser.newContext(ctxOpts)).newPage();
await anon.goto(BASE);
await anon.locator("text=האתר פרטי").waitFor({ timeout: 10000 }).catch(() => {});
check("visitor sees the private notice only", (await anon.locator("text=האתר פרטי").count()) === 1 && (await anon.locator(".cardx").count()) === 0);
await shot(anon, "00-private");

// 1-2. join
await join(Y, await invite(true), "יותם");
await join(N, await invite(false), "נועה");
check("both joined and see the board", (await Y.locator(".cardx").count()) > 5 && (await N.locator(".cardx").count()) > 5);
await shot(N, "01-board-cards");

// 3. photos render
const w = await Y.locator(".cardx .ph img").first().evaluate((img) => (img.complete ? img.naturalWidth : new Promise((r) => (img.onload = () => r(img.naturalWidth)))));
check("a photo <img> renders", w > 0, `naturalWidth=${w}`);

// 4. Yotam claims; Noa sees it live
const lampCardY = Y.locator(".cardx", { hasText: "מנורת עמידה" });
await lampCardY.getByRole("button", { name: "על זה", exact: true }).click();
await lampCardY.locator(".taken.mine").waitFor({ timeout: 5000 });
const t0 = Date.now();
let live = true;
try {
  await N.locator(".cardx", { hasText: "מנורת עמידה" }).locator("text=יותם על זה").waitFor({ timeout: 3500 });
} catch {
  live = false;
}
check("realtime: Noa sees 'יותם על זה' within 3.5 s", live, `${Date.now() - t0} ms`);
await shot(N, "02-noa-sees-claim");

// 5. tabs
await N.getByRole("tab", { name: /שלי/ }).click();
check("Noa's שלי is empty", (await N.locator(".empty", { hasText: "עוד לא לקחת כלום" }).count()) === 1);
await N.getByRole("tab", { name: /פנוי/ }).click();
check("פנוי hides the claimed lamp", (await N.locator(".cardx", { hasText: "מנורת עמידה" }).count()) === 0);
await N.getByRole("tab", { name: /הכל/ }).click();

// 5b. owner add-ons: date window + dropdowns
await N.getByLabel("מתי עלתה המודעה").selectOption("week");
const weekTitles = await N.locator(".cardx h2").allTextContents();
check("date filter 'בשבוע האחרון' drops the month-old rug and the 7-day washer, keeps the new mirror",
  weekTitles.some((t) => /מראה/.test(t)) && !weekTitles.some((t) => /שטיח|מכונת כביסה/.test(t)), weekTitles.length + " finds");
await shot(N, "03-filter-week");
await N.getByRole("button", { name: "ניקוי" }).click();
await N.getByLabel("קטגוריה").selectOption("kitchen");
const kitchen = await N.locator(".cardx h2").allTextContents();
check("category dropdown = kitchen", kitchen.length === 2 && kitchen.every((t) => /מקרר|מיקרוגל/.test(t)));
await N.getByLabel("מחיר").selectOption("0");
check("price 'רק חינם' + kitchen → empty with a clear hint", (await N.locator(".empty", { hasText: "אין תוצאות" }).count()) === 1);
await N.getByRole("button", { name: "ניקוי" }).click();
await N.getByLabel("מיון", { exact: true }).selectOption("worth");
check("sort by worth puts the 10/10 turntable first", /פטיפון/.test(await N.locator(".cardx h2").first().textContent()));
await N.getByLabel("מיון", { exact: true }).selectOption("newest");

// 6. both claim the same find at once
const mirror = (p) => p.locator(".cardx", { hasText: "מראה גדולה" }).getByRole("button", { name: "על זה", exact: true });
await Promise.all([mirror(Y).click(), mirror(N).click()]);
await Y.waitForTimeout(1500);
const { data: ms } = await admin.from("find_state").select("claimed_by").eq("source_id", "sample-mirror");
check("double claim: exactly one holder", ms?.length === 1 && !!ms[0].claimed_by);

// 6b. review R1: a fast second tap on your own fresh claim must not tell you someone has it
const toasts = [];
await N.locator("[data-sonner-toast]").first().waitFor({ state: "detached", timeout: 10000 }).catch(() => {}); // step 6's toasts gone
const chair = N.locator(".cardx", { hasText: "כיסא" }).first();
const chairBtn = chair.getByRole("button", { name: "על זה", exact: true });
const srcBefore = await N.locator(".cardx img").first().getAttribute("src");
await chairBtn.click();
await N.waitForTimeout(700); // let the toast finish its entrance
await N.screenshot({ path: `${OUT}/06-toast.png` });
const toastBox = await N.locator("[data-sonner-toast]").first().boundingBox().catch(() => null);
const navBox = await N.locator("nav.nav").boundingBox();
check("a toast sits above the bottom nav on a 360px phone", !!toastBox && !!navBox && toastBox.y + toastBox.height <= navBox.y, JSON.stringify({ toastBottom: toastBox && toastBox.y + toastBox.height, navTop: navBox?.y }));
await chair.locator("button.claim").click({ timeout: 300 }).catch(() => {}); // the stale button, tapped again
await N.waitForTimeout(1500);
toasts.push(...(await N.locator("[data-sonner-toast]").allTextContents()));
check("a second tap right after claiming gives no 'X כבר על זה' about yourself", !toasts.some((t) => /כבר על זה/.test(t)), toasts.join(" | "));
check("photo URLs stay the same across a live refresh (browser cache holds)", (await N.locator(".cardx img").first().getAttribute("src")) === srcBefore);

// 7. YOTIS end to end
const t = (min) => new Date(Date.now() + min * 60e3).toISOString();
await yotis("e2e-desk", { title: "דוגמה · שולחן כתיבה לבן", category: "bedrooms", price_ils: 200, city: "תל אביב", area: "tel_aviv", listing_url: "https://www.agora.co.il/sample/desk", source_site: "דוגמה", yotis_updated_at: t(1), listed_at: t(0) });
await N.locator(".cardx", { hasText: "שולחן כתיבה" }).waitFor({ timeout: 5000 }).then(() => check("YOTIS PUT appears live", true), () => check("YOTIS PUT appears live", false));
await N.locator(".cardx", { hasText: "שולחן כתיבה" }).getByRole("button", { name: "על זה", exact: true }).click();
await N.locator(".cardx", { hasText: "שולחן כתיבה" }).locator(".taken.mine").waitFor();
await yotis("e2e-desk", { title: "דוגמה · שולחן כתיבה לבן", category: "bedrooms", price_ils: 150, city: "תל אביב", area: "tel_aviv", listing_url: "https://www.agora.co.il/sample/desk", source_site: "דוגמה", yotis_updated_at: t(2), listed_at: t(0) });
await Y.waitForTimeout(1500);
const desk = N.locator(".cardx", { hasText: "שולחן כתיבה" });
check("new price, same card, claim kept", (await desk.count()) === 1 && (await desk.locator(".price").textContent()) === "₪150" && (await desk.locator(".taken.mine").count()) === 1);
await fetch(`${BASE}/api/yotis/finds/e2e-desk?at=${encodeURIComponent(t(3))}`, { method: "DELETE", headers: { authorization: `Bearer ${KEY}` } });
await Y.waitForTimeout(1500);
check("hidden by YOTIS → gone from the board", (await N.locator(".cardx", { hasText: "שולחן כתיבה" }).count()) === 0);
await yotis("e2e-desk", { title: "דוגמה · שולחן כתיבה לבן", category: "bedrooms", price_ils: 150, city: "תל אביב", area: "tel_aviv", listing_url: "https://www.agora.co.il/sample/desk", source_site: "דוגמה", yotis_updated_at: t(4), on_board: true });
await Y.waitForTimeout(1500);
check("re-shown → back with the claim", (await N.locator(".cardx", { hasText: "שולחן כתיבה" }).locator(".taken.mine").count()) === 1);

// 8. the sheet + viewer
await N.locator(".cardx", { hasText: "ספת שלושה" }).locator(".body").click();
await N.locator(".sheet.on h3").waitFor();
await N.waitForTimeout(500);
check("sheet keeps found ≠ confirmed apart", (await N.locator(".sheet.on", { hasText: "לא אושר מול המוכר" }).count()) === 1);
await shot(N, "04-sheet");
check("while the sheet is open the board behind it is inert", (await N.locator("[data-behind-sheet][inert]").count()) === 2);
await N.keyboard.press("Escape");
await N.waitForTimeout(300);
check("Escape closes the sheet and the board is live again", (await N.locator(".sheet.on").count()) === 0 && (await N.locator("[inert]").count()) === 0);
await N.locator(".cardx", { hasText: "ספת שלושה" }).locator(".ph").click();
await N.locator(".viewer.on").waitFor();
await N.waitForTimeout(500);
await shot(N, "05-viewer");
await N.keyboard.press("Escape");
check("viewer closes with Esc", (await N.locator(".viewer.on").count()) === 0);

// 9. modes, long title, no horizontal scroll
await yotis("e2e-long", { title: "דוגמה · " + "ארון בגדים גדול עם מראה ".repeat(6).slice(0, 130), category: "bedrooms", listing_url: "https://www.agora.co.il/sample/long", source_site: "דוגמה", yotis_updated_at: t(5) });
await Y.waitForTimeout(1500);
for (const mode of ["רשת", "רשימה", "כרטיסים"]) {
  await N.getByRole("button", { name: mode }).click();
  const sw = await N.evaluate(() => document.documentElement.scrollWidth);
  check(`mode ${mode}: no horizontal scroll`, sw <= 360, `scrollWidth=${sw}`);
  await shot(N, `06-mode-${mode === "רשת" ? "grid" : mode === "רשימה" ? "list" : "cards"}`);
}

// 9b. YOTIS messaged a seller: it takes the item, the card says so, and the person filter finds it
const or = await fetch(`${BASE}/api/yotis/finds/e2e-long/outreach`, { method: "POST", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify({ channel: "agora", sent_at: t(-1), idempotency_key: `e2e-long-msg-${Date.now()}` }) }).then((r) => r.json());
check("outreach recorded, YOTIS takes the free item", or.outcome === "ok" && or.claim === "yotis", JSON.stringify(or));
await N.waitForTimeout(1500);
const longCard = N.locator(".cardx", { hasText: "ארון בגדים" });
check("card shows 'YOTIS פנה באגורה ב־HH:MM' and YOTIS on it", (await longCard.locator(".contacted", { hasText: /^YOTIS פנה באגורה ב־\d\d:\d\d$/ }).count()) === 1 && (await longCard.locator(".taken", { hasText: "YOTIS על זה" }).count()) === 1);
check("still not 'available'", (await longCard.locator(".fresh", { hasText: "לא אושר מול המוכר" }).count()) === 1);
await N.getByLabel("מי על זה או פנה למוכר").selectOption({ label: "YOTIS" });
await N.waitForTimeout(300);
check("person filter: YOTIS shows only YOTIS's item", (await N.locator(".cardx").count()) === 1 && (await longCard.count()) === 1);
await shot(N, "06b-filter-yotis");
await N.getByRole("button", { name: "ניקוי" }).click();
await N.waitForTimeout(300);
check("clear resets the person filter", (await N.locator(".cardx").count()) > 1);

// 9d. ✕ remove: asks "only for me" or "for everyone"
{
  const washer = () => N.locator(".cardx", { hasText: "מכונת כביסה" });
  await washer().getByRole("button", { name: /הסרת/ }).click();
  await N.locator("dialog.confirm[open]").waitFor();
  await shot(N, "06e-remove-dialog");
  await N.locator("dialog.confirm[open]").getByRole("button", { name: /רק אצלי/ }).click();
  await N.waitForTimeout(1500);
  const hides = (await admin.from("find_hides").select("source_id")).data;
  check("remove only for me: gone from my board, still active for everyone", (await washer().count()) === 0 && hides.length === 1 && hides[0].source_id === "sample-washer" && (await admin.from("find_state").select("status").eq("source_id", "sample-washer").maybeSingle()).data?.status !== "not_relevant");
  const micro = () => N.locator(".cardx", { hasText: "מיקרוגל LG" });
  await micro().getByRole("button", { name: /הסרת/ }).click();
  await N.locator("dialog.confirm[open]").getByRole("button", { name: /לכולם/ }).click();
  await N.waitForTimeout(1500);
  check("remove for everyone: not relevant, in everyone's archive", (await micro().count()) === 0 && (await admin.from("find_state").select("status").eq("source_id", "sample-microwave").single()).data.status === "not_relevant");
  // put both back for the rest of the run
  await admin.from("find_hides").delete().neq("source_id", "");
  await admin.from("find_state").update({ status: "active" }).eq("source_id", "sample-microwave");
}

// 9c. seller contact: WhatsApp with YOTIS's draft + call; either part may be missing
const contact = (id, body) => fetch(`${BASE}/api/yotis/finds/${id}/contact`, { method: "PUT", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const draft = "היי, ראיתי את הספה באגורה. היא עדיין זמינה? אפשר לאסוף השבוע.";
check("contact saved", (await contact("sample-sofa", { phone: "054-123-4567", whatsapp_message: draft, address: "רחוב הרצל 12, רחובות (דוגמה)" })).outcome === "ok");
check("draft-only contact saved", (await contact("sample-lamp", { whatsapp_message: "היי, המנורה עוד אצלך?" })).has_phone === false);
await N.waitForTimeout(1500);
const sofa = N.locator(".cardx", { hasText: "ספת שלושה" });
const waHref = await sofa.locator(".cta.wa").getAttribute("href");
check("card: WhatsApp opens the seller's chat with the draft", waHref === `https://wa.me/972541234567?text=${encodeURIComponent(draft)}`, waHref ?? "none");
check("card: square call button dials the number", (await sofa.getByRole("link", { name: "חיוג למוכר" }).getAttribute("href")) === "tel:+972541234567");
const navUrl = `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent("רחוב הרצל 12, רחובות (דוגמה)")}`;
check("a real address is highlighted (solid), a city-only one is not", (await sofa.getByRole("link", { name: "ניווט לאיסוף ב־Google Maps" }).getAttribute("class")).includes("exact") && !(await N.locator(".cardx", { hasText: "מנורת עמידה" }).locator(".contactbar a[aria-label*='ניווט']").getAttribute("class")).includes("exact"));
check("card: square navigate button opens Google Maps to the address", (await sofa.getByRole("link", { name: "ניווט לאיסוף ב־Google Maps" }).getAttribute("href")) === navUrl);
check("no address: the navigate icon goes to the city and says so", (await N.locator(".cardx", { hasText: "מנורת עמידה" }).getByRole("link", { name: /ניווט ב־Google Maps להוד השרון \(אין כתובת מדויקת\)/ }).getAttribute("href")) === `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent("הוד השרון")}`);
{
  // every active sample card has a city, so each gets a navigate icon (an item with no city has none)
  const samples = N.locator(".cardx", { hasText: "דוגמה" }).filter({ has: N.locator(".foot") }).filter({ has: N.locator(".body > .meta", { hasText: /תל אביב|חדרה|הוד השרון/ }) });
  const withNav = samples.filter({ has: N.locator(".contactbar a[aria-label*='ניווט']") });
  check("every active sample card has a navigate icon", (await samples.count()) > 3 && (await withNav.count()) === (await samples.count()), `${await withNav.count()}/${await samples.count()}`);
}
check("the address is never shown as text", !(await N.locator("body").innerText()).includes("הרצל"));
check("the number is never shown as text", !(await N.locator("body").innerText()).match(/054.?123.?4567|972541234567/));
const lamp = N.locator(".cardx", { hasText: "מנורת עמידה" });
check("no number: a copy-the-message button instead of WhatsApp, no call button", (await lamp.getByRole("button", { name: "העתקת ההודעה" }).count()) === 1 && (await lamp.locator("a.cta.wa").count()) === 0 && (await lamp.getByRole("link", { name: "חיוג למוכר" }).count()) === 0);
await N.context().grantPermissions(["clipboard-read", "clipboard-write"]);
await lamp.getByRole("button", { name: "העתקת ההודעה" }).click();
check("copy puts YOTIS's draft on the clipboard", (await N.evaluate(() => navigator.clipboard.readText())) === "היי, המנורה עוד אצלך?");
await sofa.screenshot({ path: `${OUT}/06c-contact-card.png` });
await lamp.screenshot({ path: `${OUT}/06c-contact-card-no-number.png` });
await sofa.locator(".body").click();
await N.locator(".sheet.on h3").waitFor();
await N.waitForTimeout(500);
check("sheet: draft shown above the buttons", (await N.locator(".sheet.on .draft", { hasText: "היא עדיין זמינה" }).count()) === 1 && (await N.locator(".sheet.on .cta", { hasText: "חיוג" }).count()) === 1);
await N.locator(".sheet.on .draft").scrollIntoViewIfNeeded();
await shot(N, "06d-contact-sheet");
await N.keyboard.press("Escape");
await N.waitForTimeout(300);
if (await sofa.getByRole("button", { name: "על זה", exact: true }).count()) {
  await sofa.getByRole("button", { name: "על זה", exact: true }).click();
  await sofa.locator(".taken").waitFor();
}
const swRow = await N.evaluate(() => document.documentElement.scrollWidth);
check("contact row: no horizontal scroll at 360px", swRow <= 360, `scrollWidth=${swRow}`);

// 10. pickup + owner
await Y.goto(`${BASE}/pickup`);
check("pickup groups claimed finds", (await Y.locator(".group").count()) >= 1);
await Y.locator(".chip", { hasText: "YOTIS" }).click();
await Y.waitForTimeout(200);
check("pickup person chips: YOTIS shows only YOTIS's item", (await Y.locator(".group .row").count()) === 1 && (await Y.locator(".group .row", { hasText: "ארון בגדים" }).count()) === 1);
await Y.locator(".chip", { hasText: "כולם" }).click();
await Y.waitForTimeout(200);
const sofaChat = Y.locator(".prow", { hasText: "ספת שלושה" }).locator("a.cta.wa");
check("pickup: WhatsApp chat link to the seller, no draft", (await sofaChat.getAttribute("href")) === "https://wa.me/972541234567");
check("pickup: navigate to the address", (await Y.locator(".prow", { hasText: "ספת שלושה" }).locator("a.cta.sq.exact").getAttribute("href")) === navUrl);
check("pickup: no number → no chat link", (await Y.locator(".prow", { hasText: "מנורת עמידה" }).locator("a.cta.wa").count()) === 0);
// route mode: hold = stop 1, taps add 2, 3; Google Maps link in that order
const holdRow = async (text) => {
  const box = await Y.locator(".prow", { hasText: text }).locator("button.row").boundingBox();
  await Y.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await Y.mouse.down();
  await Y.waitForTimeout(650);
  await Y.mouse.up();
};
await holdRow("ספת שלושה");
await Y.locator(".routebar").waitFor();
check("route: holding an item makes it stop 1 and does not open it", (await Y.locator(".prow", { hasText: "ספת שלושה" }).locator(".stopn.on").textContent()) === "1" && (await Y.locator(".sheet.on").count()) === 0);
await Y.locator(".prow", { hasText: "מראה גדולה" }).locator("button.row").click();
await Y.locator(".prow", { hasText: "מנורת עמידה" }).locator("button.row").click();
const nums = async () => Promise.all(["ספת שלושה", "מראה גדולה", "מנורת עמידה"].map(async (t) => (await Y.locator(".prow", { hasText: t }).locator(".stopn").textContent()) ?? ""));
check("route: taps number the stops in order", (await nums()).join(",") === "1,2,3", (await nums()).join(","));
const rHref = new URL(await Y.locator(".routebar a.claim").getAttribute("href"));
check("route: Google Maps link, from here, sofa → mirror → lamp", rHref.host === "www.google.com" && !rHref.searchParams.has("origin") && rHref.searchParams.get("waypoints")?.split("|")[0] === "רחוב הרצל 12, רחובות (דוגמה)" && rHref.searchParams.get("destination") === "הוד השרון", rHref.toString());
check("route: city-only stops are flagged", /לפי עיר בלבד/.test(await Y.locator(".routebar").innerText()));
await shot(Y, "07b-pickup-route");
await Y.locator(".prow", { hasText: "מראה גדולה" }).locator("button.row").click();
check("route: tapping a stop takes it out and the rest renumber", (await nums()).join(",") === "1,,2", (await nums()).join(","));
await Y.getByRole("button", { name: "ביטול" }).click();
check("route: cancel leaves route mode", (await Y.locator(".routebar").count()) === 0 && (await Y.locator(".stopn").count()) === 0);
const swPick = await Y.evaluate(() => document.documentElement.scrollWidth);
check("pickup: no horizontal scroll", swPick <= 360, `scrollWidth=${swPick}`);
await shot(Y, "07-pickup");
await Y.goto(`${BASE}/owner`);
check("owner page renders for the owner", (await Y.locator("h1", { hasText: "ניהול" }).count()) === 1);
check("owner page marks YOTIS as an agent with no new-device button", (await Y.locator(".pr", { hasText: "YOTIS" }).getByText("סוכן, בלי כניסה ללוח", { exact: false }).count()) === 1 && (await Y.locator(".pr", { hasText: "YOTIS" }).getByRole("button", { name: "מכשיר חדש" }).count()) === 0);
const shared = ((await Y.locator(".link").first().textContent()) ?? "").trim();
check("owner page shows the board's permanent link", /\/join\/[0-9a-f]{48}$/.test(shared), shared);
await Y.getByLabel("קוד", { exact: true }).fill("4444");
await Y.getByRole("button", { name: "שמירת קוד" }).click();
await Y.getByText("יש קוד.", { exact: false }).waitFor();
await shot(Y, "08-owner");
// the same link, a new phone, an existing name → the same person (no new member)
const before = (await admin.from("members").select("id").is("revoked_at", null)).data.length;
const N2 = await (await browser.newContext(ctxOpts)).newPage();
await join(N2, shared.split("/join/")[1], "נועה");
check("the shared link: same name on a new phone is the same person", (await admin.from("members").select("id").is("revoked_at", null)).data.length === before);
// the owner's name asks for the PIN
const Y2 = await (await browser.newContext(ctxOpts)).newPage();
await Y2.goto(shared);
await Y2.getByLabel("איך קוראים לך?").fill("יותם");
await Y2.getByRole("button", { name: "כניסה ללוח" }).click();
await Y2.getByLabel("קוד המנהל").waitFor();
await shot(Y2, "09-join-pin");
await Y2.getByLabel("קוד המנהל").fill("1111");
await Y2.getByRole("button", { name: "כניסה ללוח" }).click();
await Y2.getByText("הקוד לא נכון.").waitFor();
check("wrong PIN is refused and stays on the join page", Y2.url().includes("/join/"));
await Y2.getByLabel("קוד המנהל").fill("4444");
await Y2.getByRole("button", { name: "כניסה ללוח" }).click();
await Y2.waitForURL(`${BASE}/`);
await Y2.goto(`${BASE}/owner`);
check("right PIN: the new phone is the owner", (await Y2.locator("h1", { hasText: "ניהול" }).count()) === 1);
await N.goto(`${BASE}/owner`);
check("a roommate can't open the owner page", (await N.locator("text=רק מנהל הלוח").count()) === 1);

await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
