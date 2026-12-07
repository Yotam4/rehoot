# YOTIS handoff: posting to מציאות לדירה

Everything YOTIS needs to put finds on the roommates' board. The ready-to-paste agent
instructions are in [`yotis-agent-prompt.md`](./yotis-agent-prompt.md); this page is the reference
behind them. Machine-readable contract: `GET <APP_URL>/api/yotis/openapi.json` (OpenAPI 3.1,
import it as a ChatGPT Action).

## 1. Access

| What | Value |
| --- | --- |
| Base URL | `APP_URL`: the Vercel URL of the `rehoot` project, e.g. `https://rehoot.vercel.app` |
| Auth | `Authorization: Bearer <YOTIS_API_KEY>` on every call |
| Key | The owner generates it once (`openssl rand -hex 32`), stores it as `YOTIS_API_KEY` in the Vercel project's env vars, and pastes the same value into the ChatGPT Action's **API Key → Bearer** field. It is never committed, never posted in a chat, never in Notion. Rotate it by changing both places. |
| OpenAPI | `<APP_URL>/api/yotis/openapi.json` (public; it has no data) |

A wrong or missing key → `401 {"error":"unauthorized"}` and nothing changes.

## 2. The calls

| Call | When | Body |
| --- | --- | --- |
| `PUT /api/yotis/finds/{sourceId}` | A new find you want on the board, or **any** change to one (price, photos, scores, "still live") | a Find (section 3) |
| `PUT /api/yotis/finds/{sourceId}` with `"on_board": false` | The listing is gone, sold, or no longer worth showing | the same Find, `on_board:false` |
| `DELETE /api/yotis/finds/{sourceId}?at=<your yotis_updated_at>` | Same as above, without a body. URL-encode `at` (`+` → `%2B`); an unparseable `at` → 400 | none |
| `GET /api/yotis/finds/{sourceId}` | Check what the board stored | none |
| `PUT /api/yotis/finds/{sourceId}/contact` | Add or replace the seller's number, your WhatsApp draft and/or the pickup address (section 6c). Same as sending `contact` inside the find PUT | `{ "phone"?, "whatsapp_message"?, "address"? }` |
| `DELETE /api/yotis/finds/{sourceId}/contact` | Remove them | none |
| `POST /api/yotis/finds/{sourceId}/outreach` | You messaged this find's seller for the owner (section 6b) | `{ "channel", "sent_at", "idempotency_key" }` |
| `PUT /api/yotis/needs` | After any change to the Notion checklist `מלאי וציוד לדירה`, or hourly | `{ "needs": [...] }` (section 5) |

- **`sourceId`** is your CRM's `מזהה מקור`, e.g. `agora-7731045`. Allowed: letters, digits,
  `. _ : -`, up to 80 characters. The same id always means the same find: a second PUT updates it in
  place, it never makes a duplicate.
- **Ordering.** Every PUT carries `yotis_updated_at` = when *you* changed it (ISO 8601 **with a
  time-zone offset**). The board keeps a write only if it is newer than what it has. An older or
  equal timestamp returns `{"outcome":"ignored_stale"}` and changes nothing. So retries are safe.
- **Roommates' state is theirs.** Your PUT/DELETE writes never touch who claimed a find, its status,
  or the "confirmed available" mark. Hiding and re-showing a find keeps its claim. The one exception
  is the outreach call (section 6b), which claims a *free* find for YOTIS.

Responses: `200 {"outcome":"ok"|"ignored_stale","source_id","photos_saved","warnings":[]}`,
`400 {"error":"invalid","field","message"}`, `400 {"error":"private_data","field","kind"}`,
`401`, `404` (GET/DELETE of an unknown id), `413` (body over 8 MB).

## 3. The Find

Required: `title`, `category`, `listing_url`, `source_site`, `yotis_updated_at`. Everything else
is optional; send `null` or leave it out when you don't know. **Any field not in this table is
refused** (`400 invalid`, field named), and nothing is stored.

| Field | Type, limit | Meaning |
| --- | --- | --- |
| `title` | text ≤140 | Plain Hebrew name of the item, e.g. `מקרר סמסונג שתי דלתות 450 ליטר` |
| `price_ils` | integer ≥0 | `0` = free. Unknown → `null` |
| `city` | text ≤40 | City or neighbourhood only (`תל אביב`, `הוד השרון`). **Never a street** |
| `area` | `tel_aviv` · `hod_hasharon` · `hadera` · `other` | Drives the pickup-run grouping. Default `other` |
| `category` | `bedrooms` חדרי שינה · `living` סלון · `kitchen` מטבח · `utility` שירות וניקיון · `music` מוזיקה ובידור · `decor` עיצוב ואירוח · `scooters` קורקינטים חשמליים | The checklist's 6 categories (there is no balcony), plus `scooters` for an electric scooter. `scooters` is for finds only: a need with it is refused (400) |
| `dimensions` | text ≤60 | `210×90×85 ס״מ` |
| `condition_note` | text ≤200 | What the photos show: `ריפוד שלם, כתם קטן בכרית השמאלית` |
| `to_check` | text ≤200 | What a roommate should check before pickup |
| `pickup_note` | text ≤120 | General only: `קומה 3 בלי מעלית`, `צריך לפרק`. Never an address, phone or time slot agreed with the seller |
| `car_fit` | `car` · `maybe` · `van` | Fits a regular car / maybe / needs a van |
| `floor` | integer −3..60 | |
| `elevator` | boolean | |
| `needs_disassembly` | boolean | |
| `condition_score` | integer 1..10 | Condition **judged from the photos**. Requires `condition_reason` |
| `condition_reason` | text ≤120 | One line why |
| `worth_score` | integer 1..10 | How worth it is (price vs new, age, need). Requires `worth_reason` |
| `worth_reason` | text ≤120 | e.g. `₪600 מול כ־₪3,200 חדש; 6 שנים` |
| `est_new_price_ils` | integer ≥0 | Rough new price |
| `brand_model` | text ≤60 | `Samsung RT45` |
| `age_years` | integer 0..100 | |
| `standout` | boolean | A rare, clearly great find. Use sparingly. Default `false` |
| `need_key` | text ≤60 | The checklist `מפתח` this find would fill (`sofa`). The board shows "ממלא צורך" only while that need is still open |
| `listing_url` | `https://` URL | The public listing page. Never a WhatsApp/Telegram/Messenger link |
| `source_site` | text ≤30 | `אגורה`, `פייסבוק`, `הומלס`, `יד2` |
| `listed_at` | date-time with offset | When the ad went up. **The board's "חדשות קודם" sort and "מתי עלתה" filter use this** (if missing, the time you first posted it). Send it whenever the site shows it |
| `last_seen_live_at` | date-time with offset | Last time you saw the listing still up. Shown as "המודעה נראתה פעילה לפני…" |
| `pickup_deadline` | date `YYYY-MM-DD` | If the seller said "until Friday". Drives the "דדליין קרוב" sort |
| `on_board` | boolean | `false` hides it. Default `true` |
| `yotis_updated_at` | date-time with offset | **Required.** Your change time (section 2) |
| `photos` | up to 4 items | Section 4 |

## 4. Photos

Each item is **either** `{"url": "https://cdn.agora.co.il/…"}` **or** `{"data": "<base64>"}`.

- `url`: only hosts on the board's allowlist (today: `cdn.agora.co.il`, exact host). No
  redirects are followed, ≤5 MB, must be an image. Other hosts → warning `host_not_allowed`.
- `data`: the bytes of an image you actually saw (base64, ≤5 MB). Use this for other sites.
- Never a stock photo, an AI image or a "similar item". No photo is fine: the board says
  "אין תמונה עדיין" and a roommate can add one.
- Sending `photos` replaces your earlier photos for that find. Roommates' own uploads are kept.
  Leave `photos` out to keep what's there.
- A photo problem never fails the find: you get `outcome:"ok"` with `warnings` such as
  `host_not_allowed`, `redirect_blocked`, `not_image`, `too_large`, `slots_full`.
  `superseded` means a newer PUT of yours (by `yotis_updated_at`) already set this find's photos,
  so these were not used.
- If none of the photos you send can be used, the find keeps the photos it already has.
  `"photos": []` clears them; leaving `photos` out keeps them.
- Digit groups that join (across spaces, dots, dashes incl. the maqaf ־, slashes, brackets) into an
  Israeli phone number — 10 digits starting 05/07, 9 starting 02/03/04/08/09, or with 972 / +972 /
  00972 in front — are refused as `phone`,
  even when they are a model code or sizes in metres (`0.80/0.60/0.45`). Write sizes in cm
  (`80×60×45`) and dates with a 4-digit year (`02.12.2026`).

## 5. Needs (the checklist snapshot)

`PUT /api/yotis/needs` with the **whole** list each time (it replaces the previous one):

| Notion `מלאי וציוד לדירה` | Board field | Rule |
| --- | --- | --- |
| `מפתח` | `key` | text ≤60, unique |
| `פריט` (the item name) | `name` | text ≤60 |
| `קטגוריה` | `category` | חדרי שינה→`bedrooms`, סלון→`living`, מטבח→`kitchen`, שירות וניקיון→`utility`, מוזיקה ובידור→`music`, עיצוב ואירוח→`decor`; unknown → `null`. Never `scooters` (finds only) |
| `מצב` | `status` | exactly one of `נדרש` `אופציונלי` `בירור` `הושלם` `הצעה` `לא נדרש` |
| `יעד` | `target` | integer ≥0, default 1 |
| `בבעלות מאומתת` | `owned` | integer ≥0, default 0 |
| `הערות` | **never sent** | the endpoint refuses any extra field |

## 6. What never to send (refused with `400 private_data`)

(The seller's phone has exactly one home: `contact.phone`, and the pickup address one: `contact.address`, section 6c. Anywhere else both are refused.)

Seller phone numbers, WhatsApp/Telegram/Messenger links, emails, street addresses ("רחוב הרצל 12"),
message history, your drafts to sellers, or the raw "Location"/"Details" text of a listing.
Summarise in your own words instead (`איסוף בצפון תל אביב, קומה 2`). The board checks every text
field; if it refuses, the response names the field and the kind (`phone`, `chat_link`, `street`,
`email`). Rewrite that field and PUT again.

The board has no button that messages a seller or posts anywhere.

## 6b. Messaging a seller for the owner (outreach)

The owner sometimes lets YOTIS write to a seller (WhatsApp, Agora, …) on their behalf. Only for an
item the owner approved, and only after you saw the message actually go out:

```
POST /api/yotis/finds/agora-7731045/outreach
{ "channel": "agora", "sent_at": "2026-12-07T10:32:00+02:00", "idempotency_key": "agora-7731045-msg-1" }
→ 200 {"outcome":"ok","source_id":"agora-7731045","claim":"yotis"}
```

- `channel`: `whatsapp` · `agora` · `yad2` · `facebook` · `other`. `sent_at`: ISO with offset,
  within the last 7 days. `idempotency_key`: one per message (8–80 of `A-Z a-z 0-9 . _ : -`);
  resending the same key returns `"duplicate"` and changes nothing.
- The board shows it as **YOTIS פנה באגורה ב־10:32**, and YOTIS becomes the one "on it" (`claim:"yotis"`),
  like a roommate. If a roommate already holds it, their claim stays (`claim:"member"`).
- No other field exists: never send the message text, the seller's name or phone, or a chat link.
  It never marks the item available; that is still a roommate's check after talking to the seller.
- YOTIS is a member row with no sign-in: no invite link can be made for it. `403 yotis_revoked`
  means the owner turned it off on `/owner`. `404`: unknown or hidden find. `409 key_reused`: that
  key was used for a different find.

## 6c. The seller's contact: WhatsApp, call and navigate buttons

Give the roommates one-tap contact: the board shows a green **וואטסאפ למוכר** button that opens
WhatsApp to the seller with your draft already typed (they edit and press send themselves), and a
call button, and a **ניווט** button that opens Google Maps to the pickup address. The board itself sends nothing.

Send it with the find (one call):

```json
{ "title": "...", ..., "contact": { "phone": "054-123-4567", "whatsapp_message": "היי, ראיתי את הספה באגורה. היא עדיין זמינה? נוכל לאסוף השבוע." } }
```

or on its own: `PUT /api/yotis/finds/{sourceId}/contact` with the same object.

- `address` (3–160 chars, optional): the pickup address as plain text, e.g. `"רחוב הרצל 12, רחובות"`.
  Send it only when the seller or the listing gave it (never guess). It drives the navigate button
  and is never shown as text. No phone, link or email inside; a maps URL is refused
  (`400 invalid, field contact.address`): send the words, Google Maps searches them. Every PUT of `contact`
  replaces all three fields, so resend the phone and draft when you add the address.
- **Every part is optional.** No number found → send only `whatsapp_message` (WhatsApp opens with
  the text and the roommate picks the chat; no call button). No draft → only `phone`. Neither →
  send `"contact": null` and the buttons disappear. Leaving `contact` out of a find
  PUT keeps what is there.
- `phone`: an Israeli number in any usual form (`054-1234567`, `+972 54 123 4567`, `03-6123456`).
  Foreign or broken numbers → `400 invalid, field contact.phone`. The number is never shown as text
  and never comes back in any response.
- `whatsapp_message` (≤600 chars, Hebrew, written as the owner, short and polite): the privacy
  guard still runs on it, so no phone, link, address or email inside the draft.
- It lasts 14 days at most (send it again to renew) and is deleted as soon as the item leaves the
  board. A find that is archived answers `409 not_active`; unknown or hidden `404`.
- A bad `contact` refuses the whole find PUT (nothing is stored); a stale PUT changes nothing.

## 7. Confirming it worked

1. The PUT response says `"outcome":"ok"`.
2. `GET /api/yotis/finds/{sourceId}` returns what was stored.
3. The owner page (`/owner` → יותיס) shows the last successful write and the last 20 refusals with
   their reason (never the body).

## 8. Examples

```bash
curl -X PUT "$APP_URL/api/yotis/finds/agora-7729810" \
  -H "Authorization: Bearer $YOTIS_API_KEY" -H "Content-Type: application/json" \
  -d '{"title":"מקרר סמסונג שתי דלתות 450 ליטר","price_ils":600,"city":"תל אביב","area":"tel_aviv",
       "category":"kitchen","dimensions":"70×65×178 ס״מ","condition_note":"חזית בלי שקעים",
       "to_check":"גיל המדחס, רעשים","pickup_note":"קומה 1 עם מעלית","car_fit":"van",
       "condition_score":7,"condition_reason":"נקי מבחוץ, לא רואים את הפנים",
       "worth_score":8,"worth_reason":"₪600 מול כ־₪3,200 חדש; 6 שנים","need_key":"fridge",
       "listing_url":"https://www.agora.co.il/toGet.asp?id=7729810","source_site":"אגורה",
       "listed_at":"2026-12-03T09:12:00+02:00","last_seen_live_at":"2026-12-06T08:00:00+02:00",
       "yotis_updated_at":"2026-12-06T08:01:00+02:00",
       "photos":[{"url":"https://cdn.agora.co.il/…/1.jpg"}]}'
```

```bash
# hide it (sold)
curl -X DELETE "$APP_URL/api/yotis/finds/agora-7729810?at=2026-12-06T12:00:00%2B02:00" \
  -H "Authorization: Bearer $YOTIS_API_KEY"
```

```bash
curl -X PUT "$APP_URL/api/yotis/needs" -H "Authorization: Bearer $YOTIS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"needs":[{"key":"fridge","name":"מקרר","category":"kitchen","status":"נדרש","target":1,"owned":0}]}'
```
