# Decisions (don't re-litigate without a reason)

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-06 | **D1 Sign-in = per-person invite links** (single use, 48 h, anonymous Supabase user bound to a member) | Email magic links need SMTP and a check on every new device; the owner picked invite links |
| 2026-12-06 | **D2 YOTIS writes to the board directly** through a bearer-key API; the board never reads Notion | A Notion webhook sync is ~3× the moving parts and leaks CRM fields; the owner said YOTIS's output can change freely |
| 2026-12-06 | **D3 Notion stays YOTIS's private CRM** | Keeps seller contact data off the board by construction |
| 2026-12-06 | **D4 Dedicated free infra** (Supabase org `rehoot`, Vercel Hobby `rehoot`) | Nothing shared with Ela Maayan; no paid plan |
| 2026-12-06 | **D5 Photos: allowlisted URL fetch (Agora CDN) or bytes YOTIS saw**, re-encoded to WebP, private bucket | No hotlinking, no bypassing access; no stock/AI images |
| 2026-12-06 | Dropped `INVITE_PEPPER` | 192-bit random tokens; a plain sha256 stored in Postgres needs no server secret |
| 2026-12-06 | Local realtime pinned to `v2.186.0` | The CLI's default realtime crashes in an IPv6-less container |
| 2026-12-06 | **Realtime via `board_pulse`**, not row subscriptions | A hidden find fails the member's RLS, so its UPDATE is never delivered; one pulse row per statement fixes it and coalesces bursts |
| 2026-12-06 | **Member photo uploads keep their slots**; YOTIS fills what's left (max 4) | The plan's "YOTIS first" would have deleted a roommate's photo on YOTIS's next PUT |
| 2026-12-06 | **Owner add-ons: relevance-date sort + "מתי עלתה" window + dropdown filters** (category, area, price, scores) | Owner request. The date is `listed_at`, else `created_at`, counted in Israel days. Native `<select>`s (the phone's own picker), no schema change needed |
| 2026-12-06 | `cacheComponents` stays on (Next 16 default); private pages render inside `<Suspense>` with `connection()` | Route segment `dynamic` is incompatible with it |
| 2026-12-06 | **Review R1: one read gate for photos** — dropped the member storage policy; `loadBoard` signs with the service role for the paths the member's RLS read returned, cached per path (reused while ≥30 min left) | The storage policy ignored `on_board`, so hidden finds' photos stayed listable/signable (H1/H2 in `.reflect/`). Re-signing per refresh also changed every `<img src>` on every pulse |
| 2026-12-06 | **Review R3 redesign: phones are found as digit runs, erring toward refusing** — digit groups joined across any separator, Israeli phone shapes with digit boundaries only; only unambiguous dates (valid day/month, 4-digit year) and H:MM times are blanked first | Three rounds of lookbehind/date tweaks each opened a new hole (glued "טל.054…", pair-grouped landlines). A refused find costs YOTIS a rephrase; a leaked number can't be taken back. Accepted false positives: a 2-digit-year date like `03-12-26` and a model code shaped like a phone |
| 2026-12-06 | **Review R3: one photo clock per find** (`yotis_photo_sets`, written only by `photos_replace_yotis`, also by a clearing `photos: []`) decides "superseded"; photos sent but all unusable keep the find's current photos | The rows' own timestamp missed a newer PUT that cleared photos; `finds.yotis_updated_at` also moves on photo-less PUTs and hides |
