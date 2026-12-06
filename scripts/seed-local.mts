// LOCAL demo data through the real YOTIS API. Every title is prefixed "דוגמה ·" and every photo is a
// simple drawing (not a stock or AI photo). Usage: npm run dev, then `npm run seed:local`.
import sharp from "sharp";

const base = process.env.APP_URL ?? "http://127.0.0.1:3000";
const key = process.env.YOTIS_API_KEY;
if (!key || !base.startsWith("http://127.0.0.1")) {
  console.error("seed-local runs only against a local app with YOTIS_API_KEY set (.env.local).");
  process.exit(1);
}

const SHAPES: Record<string, string> = {
  sofa: '<rect x="70" y="120" width="260" height="70" rx="14" fill="#7d8796"/><rect x="85" y="80" width="230" height="60" rx="16" fill="#8d97a6"/><rect x="55" y="105" width="40" height="85" rx="12" fill="#6f7988"/><rect x="305" y="105" width="40" height="85" rx="12" fill="#6f7988"/>',
  fridge: '<rect x="140" y="30" width="120" height="200" rx="10" fill="#c3cad1"/><line x1="200" y1="30" x2="200" y2="230" stroke="#9aa3ab" stroke-width="3"/>',
  turntable: '<rect x="80" y="80" width="240" height="130" rx="10" fill="#3a3a3a"/><circle cx="175" cy="145" r="52" fill="#141414"/><circle cx="175" cy="145" r="14" fill="#c0392b"/>',
  lamp: '<path d="M160 40h80l25 60H135z" fill="#e8d6a8"/><rect x="196" y="100" width="8" height="120" fill="#b8913a"/><ellipse cx="200" cy="225" rx="40" ry="8" fill="#b8913a"/>',
  washer: '<rect x="140" y="45" width="120" height="180" rx="10" fill="#f8f9fa" stroke="#adb5bd" stroke-width="3"/><circle cx="200" cy="145" r="42" fill="#ced4da"/><circle cx="200" cy="145" r="30" fill="#8fa7bd"/>',
  box: '<rect x="120" y="80" width="160" height="120" rx="10" fill="#9aa5b1"/><rect x="135" y="95" width="95" height="90" rx="6" fill="#4a525a"/>',
  shelf: '<rect x="120" y="30" width="75" height="200" fill="#fff" stroke="#adb5bd" stroke-width="3"/><rect x="205" y="30" width="75" height="200" fill="#fff" stroke="#adb5bd" stroke-width="3"/>',
};
const drawing = async (shape: string, hue: string, k: number) =>
  (
    await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 400 300"><rect width="400" height="300" fill="${hue}"/><rect y="230" width="400" height="70" fill="#00000012"/><g transform="translate(0,${k * 6}) scale(${1 + k * 0.04})">${SHAPES[shape]}</g><text x="12" y="290" font-family="sans-serif" font-size="14" fill="#00000080">SAMPLE</text></svg>`))
      .png()
      .toBuffer()
  ).toString("base64");

const H = 3_600_000;
const iso = (hoursAgo: number) => new Date(Date.now() - hoursAgo * H).toISOString();
const day = (inDays: number) => new Date(Date.now() + inDays * 24 * H).toISOString().slice(0, 10);

type S = Record<string, unknown> & { id: string; shape?: string; hue?: string; n?: number };
const FINDS: S[] = [
  { id: "sample-sofa", title: "ספת שלושה מושבים אפורה מבד עם כריות נוי וכיסוי נשלף לכביסה", price_ils: 0, city: "הוד השרון", area: "hod_hasharon", category: "living", dimensions: "210×90×85 ס״מ", condition_note: "ריפוד שלם, כתם קטן בכרית השמאלית", to_check: "לבדוק פשפשים בתפרים ומתחת לבסיס", pickup_note: "קומה 3 בלי מעלית", car_fit: "van", floor: 3, elevator: false, condition_score: 8, condition_reason: "בד נקי, בלי קרעים או שקיעה בתמונות", worth_score: 9, worth_reason: "חינם, ספה חדשה דומה עולה כ־₪3,500", est_new_price_ils: 3500, standout: true, need_key: "sofa", listed_at: iso(48), last_seen_live_at: iso(5), pickup_deadline: day(4), shape: "sofa", hue: "#cfd8e3", n: 3 },
  { id: "sample-fridge", title: "מקרר סמסונג שתי דלתות 450 ליטר", price_ils: 600, city: "תל אביב", area: "tel_aviv", category: "kitchen", dimensions: "70×65×178 ס״מ", condition_note: "חזית בלי שקעים, הגומיות נראות שלמות", to_check: "גיל המדחס, רעשים, ריח בפנים", pickup_note: "קומה 1 עם מעלית", car_fit: "van", floor: 1, elevator: true, condition_score: 7, condition_reason: "נקי מבחוץ, לא רואים את הפנים", worth_score: 8, worth_reason: "₪600 מול כ־₪3,200 חדש; 6 שנים", est_new_price_ils: 3200, brand_model: "Samsung RT45", age_years: 6, need_key: "fridge", listed_at: iso(72), last_seen_live_at: iso(2), shape: "fridge", hue: "#e3e7ea", n: 2 },
  { id: "sample-turntable", title: "פטיפון Technics עם 40 תקליטים", price_ils: 350, city: "חדרה", area: "hadera", category: "music", dimensions: "45×37×16 ס״מ", condition_note: "מכסה שקוף שרוט קלות", to_check: "שהזרוע והמחט עובדים", car_fit: "car", condition_score: 8, condition_reason: "נראה מתוחזק, בלי סדקים", worth_score: 10, worth_reason: "הפטיפון לבד שווה יותר מהמחיר", standout: true, listed_at: iso(96), last_seen_live_at: iso(26), shape: "turntable", hue: "#efe3d0", n: 3 },
  { id: "sample-table", title: "שולחן אוכל מעץ מלא נפתח ל־8 סועדים כולל 4 כיסאות", price_ils: 0, city: "תל אביב", area: "tel_aviv", category: "living", dimensions: "160 (220 פתוח)×90 ס״מ", condition_note: "סימני שימוש על המשטח", to_check: "יציבות הכיסאות", car_fit: "van", needs_disassembly: true, condition_score: 6, condition_reason: "שריטות על המשטח", worth_score: 8, worth_reason: "חינם, עץ מלא", need_key: "dining", listed_at: iso(3), last_seen_live_at: iso(2), pickup_deadline: day(0) },
  { id: "sample-lamp", title: "מנורת עמידה וינטג׳ מפליז", price_ils: 80, city: "הוד השרון", area: "hod_hasharon", category: "decor", dimensions: "גובה 160 ס״מ", condition_note: "פטינה על הפליז, האהיל שלם", to_check: "שהחיווט תקין", car_fit: "car", condition_score: 7, condition_reason: "פטינה, בלי שקעים", worth_score: 7, worth_reason: "מחיר טוב לפליז אמיתי", listed_at: iso(20), last_seen_live_at: iso(4), shape: "lamp", hue: "#f1e6c8", n: 2 },
  { id: "sample-washer", title: "מכונת כביסה בוש 7 ק״ג", price_ils: 450, city: "הוד השרון", area: "hod_hasharon", category: "utility", dimensions: "60×55×85 ס״מ", condition_note: "הגומייה בדלת נראית נקייה", to_check: "צינורות, רעידות בסחיטה", pickup_note: "קומה 2 בלי מעלית", car_fit: "van", floor: 2, elevator: false, condition_score: 6, condition_reason: "משומשת אבל שלמה", worth_score: 7, worth_reason: "8 שנים, מחיר הוגן", brand_model: "Bosch Serie 4", age_years: 8, listed_at: iso(170), last_seen_live_at: iso(75), shape: "washer", hue: "#dde6ee", n: 1 },
  { id: "sample-shelves", title: "שני ארונות ספרים לבנים מאיקאה", price_ils: 100, city: "תל אביב", area: "tel_aviv", category: "bedrooms", dimensions: "80×28×202 ס״מ כל אחד", condition_note: "פינה מקולפת באחד", to_check: "שכל המדפים והברגים שם", car_fit: "maybe", needs_disassembly: true, condition_score: 7, condition_reason: "נקי, פינה אחת מקולפת", worth_score: 7, worth_reason: "₪50 ליחידה", listed_at: iso(120), last_seen_live_at: iso(50), shape: "shelf", hue: "#e9ecef", n: 1 },
  { id: "sample-microwave", title: "מיקרוגל LG עם גריל", price_ils: 120, city: "תל אביב", area: "tel_aviv", category: "kitchen", dimensions: "48×37×28 ס״מ", condition_note: "נקי מבפנים בתמונה", to_check: "שהצלחת מסתובבת", car_fit: "car", condition_score: 8, condition_reason: "נקי, בלי חלודה", worth_score: 7, worth_reason: "מחיר הוגן", need_key: "microwave", listed_at: iso(6), last_seen_live_at: iso(6), shape: "box", hue: "#e6e1d8", n: 1 },
  { id: "sample-speakers", title: "זוג רמקולים JBL מדף + מגבר ימאהה", price_ils: 400, city: "חדרה", area: "hadera", category: "music", condition_note: "רשתות שלמות", to_check: "לשמוע שאין רעש בווליום גבוה", car_fit: "car", condition_score: 8, condition_reason: "נראים שמורים", worth_score: 9, worth_reason: "סט שלם במחיר של המגבר לבד", standout: true, listed_at: iso(30), last_seen_live_at: iso(6), shape: "turntable", hue: "#e2dccf", n: 2 },
  { id: "sample-mirror", title: "מראה גדולה עם מסגרת עץ", price_ils: 0, city: "הוד השרון", area: "hod_hasharon", category: "decor", dimensions: "180×70 ס״מ", condition_note: "הזכוכית שלמה", to_check: "שאין סדקים בפינות", car_fit: "maybe", condition_score: 9, condition_reason: "כמו חדשה", worth_score: 8, worth_reason: "חינם", listed_at: iso(2), last_seen_live_at: iso(1), shape: "shelf", hue: "#f3efe7", n: 1 },
  { id: "sample-chair", title: "כיסא משרדי ארגונומי עם משענת ראש", price_ils: 150, city: "תל אביב", area: "tel_aviv", category: "bedrooms", condition_note: "הבד במושב קצת דהוי", to_check: "שהבוכנה מחזיקה גובה", car_fit: "car", condition_score: 6, condition_reason: "דהוי, שלם", worth_score: 7, worth_reason: "חדש כ־₪900", est_new_price_ils: 900, listed_at: iso(80), last_seen_live_at: iso(28), shape: "lamp", hue: "#dfe5ea", n: 1 },
  { id: "sample-rug", title: "שטיח סלון גדול בגווני כחול", price_ils: 0, city: "תל אביב", area: "tel_aviv", category: "living", dimensions: "240×170 ס״מ", condition_note: "קצוות שלמים", to_check: "ריח, כתמים", pickup_note: "נכנס לרכב מגולגל", car_fit: "car", condition_score: 7, condition_reason: "צבעים חיים", worth_score: 8, worth_reason: "חינם", need_key: "rug", listed_at: iso(800), last_seen_live_at: iso(50), shape: "box", hue: "#d6e0ee", n: 1 },
];

async function put(path: string, body: unknown) {
  const res = await fetch(`${base}${path}`, { method: "PUT", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

const needs = [
  { key: "sofa", name: "ספה", category: "living", status: "נדרש", target: 1, owned: 0 },
  { key: "fridge", name: "מקרר", category: "kitchen", status: "נדרש", target: 1, owned: 0 },
  { key: "dining", name: "שולחן אוכל", category: "living", status: "נדרש", target: 1, owned: 0 },
  { key: "microwave", name: "מיקרוגל", category: "kitchen", status: "אופציונלי", target: 1, owned: 0 },
  { key: "rug", name: "שטיח", category: "living", status: "הושלם", target: 1, owned: 1 },
];
console.log("needs:", (await put("/api/yotis/needs", { needs })).status);
for (const f of FINDS) {
  const { id, shape, hue, n = 0, title, ...rest } = f;
  const photos = shape ? await Promise.all(Array.from({ length: n }, async (_, k) => ({ data: await drawing(shape, hue!, k) }))) : undefined;
  const r = await put(`/api/yotis/finds/${id}`, { ...rest, title: `דוגמה · ${title}`, listing_url: `https://www.agora.co.il/sample/${id}`, source_site: "דוגמה", yotis_updated_at: new Date().toISOString(), photos });
  console.log(id, r.status, r.body.outcome ?? r.body.error, r.body.photos_saved ?? "", r.body.warnings?.join(",") ?? "");
}
