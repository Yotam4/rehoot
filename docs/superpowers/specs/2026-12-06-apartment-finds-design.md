# מציאות לדירה / Apartment Finds: design

Status: approved in brainstorming, 2026-12-06. Next: implementation plan (`writing-plans`), then
Mobbin research and one RTL mock before any UI is built.

## 1. What this is

A private Hebrew RTL web app for four roommates furnishing an apartment in central Tel Aviv
(four bedrooms, a large living room, **no balcony**). The roommates' assistant **YOTIS** finds free
or unusually good-value items and posts them to the board. The roommates browse, decide who
handles each find, and track pickup.

The main acceptance test: **YOTIS adds, edits or hides a find, and it shows up on the site with no
code change, no Git push and no redeploy.**

### Non-goals

- No messaging sellers, no WhatsApp posting, no reserving or negotiating. No button does any of
  this, ever.
- "Claimed on our board" never means "reserved by the seller". "Listing found" never means
  "available".
- No email sign-in, OTP or signup form.
- No paid plan on any service.
- Nothing shared with Ela Maayan's infrastructure (its Supabase org, project or Vercel project).

## 2. Key decisions (with the rejected options)

| Decision | Chosen | Rejected and why |
| --- | --- | --- |
| Sign-in | Per-person single-use invite link, 48h expiry, name entered once, device stays signed in | Email magic link: needs custom SMTP and an email check on every new device, which is slower than 1 minute |
| How finds arrive | **YOTIS writes to the board directly** through an authenticated API | Notion webhook sync: about 3x the moving parts, and it needs board fields inside the private CRM. Live Notion reads: slow and rate-limited |
| Notion | Stays YOTIS's private CRM. **The board never reads Notion** | n/a |
| Hosting | New Vercel project `rehoot` (Hobby) + Supabase project `rgpkhfcifqsvrnijameb` in the free `rehoot` org | Ela Maayan's Pro org: paid and not separate |

The owner's note (2026-12-06): YOTIS's output and its destination can be changed freely. That is
what made the direct API possible.

## 3. Architecture

- **App:** Next.js (App Router, TypeScript) on Vercel Hobby. Server components for reads; Route
  Handlers for the YOTIS API; Supabase RPCs for every roommate write.
- **Data:** Supabase Postgres + Auth (anonymous sign-in) + Storage (private bucket) + Realtime.
- **Secrets** (Vercel env only, never in the repo, which is **public**): `SUPABASE_SERVICE_ROLE_KEY`,
  `YOTIS_API_KEY`, `INVITE_PEPPER`. Public env: `NEXT_PUBLIC_SUPABASE_URL`, the publishable key.

### 3.1 Tables, one writer each

**`finds`: written only by YOTIS** (through the service role in the YOTIS route handler).

| Column | Type | Notes |
| --- | --- | --- |
| `source_id` | text PK | the stable listing ID YOTIS already uses (`מזהה מקור`) |
| `title` | text | required |
| `price_ils` | int null | `0` = חינם; null = unknown |
| `city` | text null | city only, never a street |
| `area` | enum `tel_aviv` · `hod_hasharon` · `hadera` · `other` | the search hub it falls under; powers the pickup run |
| `category` | enum, the checklist's 6: `bedrooms` חדרי שינה · `living` סלון · `kitchen` מטבח · `utility` שירות וניקיון · `music` מוזיקה ובידור · `decor` עיצוב ואירוח | required |
| `dimensions` | text null | e.g. `200×90×80 ס"מ` |
| `condition_note` | text null | what the photos show (≤200 chars) |
| `to_check` | text null | what is still to check (≤200). YOTIS adds the bed-bug check for anything upholstered |
| `pickup_note` | text null | one key pickup detail (≤120) |
| `car_fit` | enum `car` · `maybe` · `van` null | |
| `floor` | smallint null | |
| `elevator` | bool null | |
| `needs_disassembly` | bool null | |
| `condition_score` | smallint 1–10 null | label "מצב לפי התמונות"; requires `condition_reason` |
| `condition_reason` | text null | ≤120 |
| `worth_score` | smallint 1–10 null | how worth it the find is; requires `worth_reason` |
| `worth_reason` | text null | ≤120 |
| `est_new_price_ils` | int null | |
| `brand_model` | text null | |
| `age_years` | smallint null | |
| `standout` | bool default false | the finds YOTIS pinged about |
| `need_key` | text null | matches `needs.key` |
| `listing_url` | text | required, https only |
| `source_site` | text | e.g. `agora`, `homeless`, `facebook` |
| `listed_at` | timestamptz null | when the ad went up |
| `last_seen_live_at` | timestamptz null | when YOTIS last saw the listing live |
| `pickup_deadline` | date null | "must go by…" |
| `on_board` | bool | `false` hides the find |
| `yotis_updated_at` | timestamptz | YOTIS's own timestamp for this version; used for ordering |
| `created_at` / `updated_at` | timestamptz | |

**`find_photos`: written only by the server.** `source_id`, `position` 0–3, `storage_path`,
`origin` (`yotis` | `member_upload`), `uploaded_by` (member, null for YOTIS). Up to 4 per find.

**`find_state`: written only through roommate RPCs.** It is a separate table, so a YOTIS update
cannot overwrite a roommate action.

| Column | Notes |
| --- | --- |
| `source_id` PK/FK | |
| `claimed_by` member null, `claimed_at` | who is handling it |
| `destination` `shared` · `room` null, `destination_member` | shared apartment, or that member's own room |
| `status` `active` · `collected` · `not_relevant` | |
| `availability_confirmed_at`, `confirmed_by` | "אישרתי מול המוכר שזה זמין", the only thing that means availability |
| `updated_at`, `updated_by` | |

**`needs`: written only by YOTIS** (a snapshot of Notion's `מלאי וציוד לדירה`). `key` PK (`מפתח`),
`name`, `category`, `status` (`נדרש`/`אופציונלי`/`בירור`/`הושלם`/`הצעה`/`לא נדרש`), `target`,
`owned`, `updated_at`. **Never the `הערות` notes.** A need is "open" when its status is `נדרש`, or
`אופציונלי`, and `owned < target`.

**`members`**: `id`, `display_name` (shown, not authentication), `is_owner`, `revoked_at`.
**`devices`**: `auth_user_id` PK (a Supabase anonymous user) → `member_id`, `label`, `last_seen_at`,
`revoked_at`.
**`invites`**: `id`, `token_hash` (HMAC-SHA256 with `INVITE_PEPPER`; the raw token is shown once),
`member_id` null (null means a new person, set means a replacement device), `expires_at`
(+48h), `used_at`, `revoked_at`, `created_by`.
**`yotis_events`**: `at`, `endpoint`, `source_id` null, `outcome` (`ok` | `ignored_stale` |
`rejected`), `reason` text. **Never a request body.** The newest 200 are kept.

### 3.2 Access rules

- `is_active_member()`: true when `auth.uid()` has a non-revoked device whose member is not revoked.
- **RLS:** every table has `select` only for `is_active_member()` (and `invites`, `devices`,
  `yotis_events` are owner-only to read). **No table grants insert, update or delete to the
  `anon` or `authenticated` roles.** Every write goes through a `security definer` RPC, or through
  the service role on the server.
- **Storage:** bucket `photos`, private. `storage.objects` select policy uses `is_active_member()`.
  Pages get 1-hour signed URLs, generated server-side.
- **RPCs (each checks `is_active_member()`):**
  - `claim_find(source_id)`: a single `update … set claimed_by = me where claimed_by is null and
    status = 'active' returning *`, upserting the row first. **Two concurrent claims → exactly one
    winner.** The loser gets an error naming the current claimant.
  - `release_find`, `set_status(collected|not_relevant)`, `set_destination(shared|room)`,
    `confirm_availability`: the claimant only, or the owner.
  - `owner_*` (owner only): correct any `find_state`, create or revoke invites, revoke devices or
    members.
  - `redeem_invite(token, display_name)`: hashes the token, checks it is unused, unexpired and not
    revoked, then marks it used **in the same statement** (single use under a race), creates or
    attaches the member, and binds the caller's anonymous `auth.uid()` as a device.

### 3.3 YOTIS API

Auth: `Authorization: Bearer <YOTIS_API_KEY>`, compared in constant time. A wrong or missing key → 401.
Published as an OpenAPI 3.1 document at `/api/yotis/openapi.json`, so YOTIS can use it as a
ChatGPT Action.

- `PUT /api/yotis/finds/{sourceId}`: a full upsert of the `finds` fields above.
  - **Strict schema (zod `.strict()`): an unknown field → 400 naming the field, and nothing is
    stored.** There are no free "notes" or "details" fields, and the text fields have length caps.
    This is how street addresses, phone numbers and chat links stay out.
  - A server-side guard also rejects text that matches a phone number, a `wa.me`/`chat.whatsapp`
    or `t.me` link, or an Israeli street-address pattern (`רחוב|רח׳|שד׳` + a number) → 400.
  - If `yotis_updated_at` ≤ the stored one → 200 `ignored_stale`, and nothing changes
    (out-of-order calls and duplicates).
  - `on_board: false` hides the find. `find_state` is kept, so re-sharing restores the claim.
  - `photos`: up to 4 items, each either `{ data: base64 }` (≤5 MB) or `{ url }`. A URL is fetched
    only from an allowlist (initially `cdn.agora.co.il`), with no cookies, no auth headers and a
    timeout. The content type must be an image. Every photo is re-encoded to WebP ≤1200px. A photo
    failure does not fail the find: it is saved, and the event records the reason.
  - The response is `{ outcome, source_id, photos_saved, warnings[] }`.
- `DELETE /api/yotis/finds/{sourceId}`: the same as `on_board: false`.
- `PUT /api/yotis/needs`: replaces the whole needs snapshot in one transaction (strict schema,
  ≤300 items).
- `GET /api/yotis/finds/{sourceId}`: returns the board's stored version, so YOTIS can confirm a write.

**Photo policy** (checked 2026-12-06; not legal advice):
- **Agora:** its terms contain no clause about copying images, and robots.txt does not block
  `/deals_images` → allowlisted, for a private 4-person board with a link back.
- **Homeless:** terms unread (the site returned 403 to automated access) → not allowlisted. YOTIS
  may upload the photo bytes it saw, or members upload one.
- **Facebook:** its terms forbid automated collection → never fetched. Members upload, or the
  card shows "אין תמונה עדיין".
- Never stock photos, never AI images, never bypassing a login or hotlink protection.

## 4. Screens

UI copy is Hebrew, `dir="rtl"`, and laid out for a phone first (a 360×800 target, ≥44px touch
targets). The visual design comes later: Mobbin research → one interactive RTL mock → owner
approval → build.

1. **`/join/[token]`.** One field, "איך קוראים לך?", and one button. On success it creates an
   anonymous session and redeems the invite, then sends the person to `/`. A bad, expired, used or
   revoked link: "הקישור הזה כבר לא פעיל. בקשו מיותם קישור חדש." Visitors with no session who open
   any other page see a neutral "האתר פרטי" page with no data.
2. **`/`, the board.**
   - Search (title, city, notes).
   - Sticky tabs: `הכל` · `פנוי` · `שלי` · `מישהו על זה`.
   - A chip row that scrolls sideways: `צריך` (fills an open need) · `חינם` · `נכנס לרכב` ·
     `בולטים` · `משותף` · `לחדר שלי` · the 6 categories.
   - Default: active, `on_board` finds, newest first.
   - A `ארכיון` link at the bottom (collected and not relevant).
   - **Card:**
     - The first photo, full width, with the price on it ("חינם" emphasized), or an honest
       "אין תמונה עדיין".
     - The title on up to 2 lines, then city · dimensions.
     - One line of `condition_note` and one pickup detail.
     - Freshness: "נראתה פעילה לפני יומיים · לא אושר מול המוכר", or "אושר זמין ע״י נועה, היום".
       A deadline badge when `pickup_deadline` is set.
     - The two scores, small.
     - A need marker: "ממלא צורך: מקרר (0/1)".
     - A `אני על זה` button, or the chip "נועה על זה".
     - A "למודעה ↗" link.
   - Tap the photo → a full-screen viewer, swipe between up to 4 photos.
   - Tap the card → a detail sheet with:
     - to-check, specs, value vs new, and the score reasons
     - shared / my room
     - confirm availability
     - release / collected / not relevant
     - upload a photo (members, when there are fewer than 4)
   - **Realtime:** `find_state` and `finds` changes update every open board within about a second.
3. **`/pickup`, pickup run.** Claimed, active finds grouped by `area`, then by city. Each group
   shows its count, how many need a van, and its earliest deadline. Items are sorted by deadline.
   Read-only planning; it opens the same detail sheet.
4. **`/owner`, owner only.**
   - Members and their devices, with revoke for each.
   - "הזמנה חדשה" / "הזמנה למכשיר חדש": shows the link once, with a copy button. **Nothing is
     sent.**
   - YOTIS health: the last successful write time and the last 20 rejected or ignored events, with
     their reasons.
   - Correct any claim or status.

## 5. Failure states

| Failure | What the person sees |
| --- | --- |
| YOTIS sends a bad payload | 400 with the field; nothing stored; listed on `/owner` |
| YOTIS sends a stale or duplicate update | 200 `ignored_stale`; nothing changes |
| A photo import fails | The find is saved, the card shows "אין תמונה עדיין" + upload, and the warning goes to YOTIS |
| A claim race is lost | Toast "נועה כבר על זה", and the card updates to show it |
| Offline or a failed load | The last board stays, with a quiet "לא מעודכן" note; write buttons disabled (no fake success) |
| An invite is expired, used or revoked | The plain message from §4.1; no retry loop |
| A device or member is revoked | The next request shows "האתר פרטי"; no data |

## 6. Scale

The scale review will be re-checked with `optimize-data` at the plan stage.

- **Volumes:** about 100–500 finds over the apartment's lifetime (86 in the CRM today). 4 members,
  ≤8 devices. About 20 YOTIS writes a day plus 1 needs snapshot an hour. ≤4 photos a find, at about
  150 KB each after WebP, so ≤300 MB worst case.
- **Board read:** one query, `on_board and status in view`, ordered by `created_at desc`,
  **`limit 200`**, joined to `find_state` and the first photo. Index `finds (on_board, created_at
  desc)`; `find_state (claimed_by)`. The archive is paginated at 50.
- **Signed URLs:** generated in one batch call per page render (`createSignedUrls`), not one per
  card.
- **Cache tier:** none. The data is private, so pages are dynamic and never edge-cached
  (`Cache-Control: private, no-store`). Realtime replaces polling.
- **Free tier fit:** the Supabase free plan (500 MB DB, 1 GB storage, Realtime) and Vercel Hobby.
  A free Supabase project pauses after 7 idle days, so a daily Vercel cron hits a cheap health
  endpoint.
- **Deferred:** no full-text index (`ilike` over ≤500 rows is enough). Revisit at more than
  2,000 finds.

## 7. Privacy proof (automated, before handoff)

1. A visitor with no session calling the PostgREST API on every table and RPC → empty or denied.
2. A Storage object URL with no session, or with an expired signed URL → denied.
3. A revoked device's live session → reads nothing.
4. The YOTIS API without the key, or with a wrong key → 401.
5. A YOTIS payload with an unknown field (`address`, `contact`) or a phone, chat link or street
   in text → 400, nothing stored.
6. A seeded private marker string sent in a rejected payload → 0 hits in responses, the DB,
   `yotis_events` and server logs.
7. Two concurrent `claim_find` calls → exactly one winner (a pgTAP or SQL test, plus an app-level
   test).
8. A concurrent double `redeem_invite` on one token → one success.

## 8. Demo and acceptance (owner walkthrough)

Phone width, Hebrew RTL, long titles, two separate roommate sessions:
1. Invite → enter name → the board shows a real photo on the card.
2. Claim a find → the second session sees "X על זה" live.
3. Filter `שלי` and `פנוי`.
4. A concurrent claim cannot win twice.
5. A visitor with no session can read nothing (API and storage URLs).
6. YOTIS end to end: PUT a find → it appears; PUT it again with a changed price → the same card
   updates with no duplicate and **the claim is kept**; `on_board: false` → it disappears; PUT it
   back → the claim is still there.

Until real credentials exist, all of this runs against a local Supabase with **clearly labeled
sample finds** ("דוגמה"). Nothing is called live until verified live.

## 9. Setup the owner still has to do

1. Reconnect the Supabase connector in claude.ai with access to the `rehoot` org (today it sees
   only Ela Maayan).
2. Approve creating the Vercel project `rehoot` (free) from `Yotam4/rehoot`.
3. Give YOTIS its API key and OpenAPI URL as a ChatGPT Action, and update its instructions per the
   handoff.
4. Optional: make the GitHub repo private.

## 10. Handoff for YOTIS (delivered with the build)

- Which endpoint to call and when: PUT on every new or changed find you want on the board;
  `on_board:false` to hide; PUT needs after each checklist change or hourly.
- The exact field list (§3.1) and what never to send (contact details, street, chat links,
  drafts, message history).
- How to add a photo (bytes you saw, or an Agora CDN URL).
- How to confirm: `GET /api/yotis/finds/{id}` returns the stored version, and the owner page shows
  the event.

## 11. Later (not v1)

- "Our measurements" + automatic fit checks (doorway, elevator, each roommate's car).
- Real pickup location (owner, 2026-12-06): when a seller lists a precise location, or YOTIS finds
  it, store it so a "where is it" view and a navigation button can use it. This crosses the v1
  privacy line (exact addresses never reach the board), so it needs its own design: who may see
  it, whether it is shown only to the claimant, and how it is removed after pickup.
