# Invariants (check on every change)

| # | Invariant | Guard |
| --- | --- | --- |
| I1 | **One writer per table.** `finds`, `needs`: YOTIS via service-role `yotis_*` RPCs. `find_photos`: `photos_replace_yotis` / `photos_add_member` (service role, after the route checked the caller). `find_state`: roommates via security-definer RPCs only. No client writes a table. | `rls.int.test.ts` "cannot write tables directly (42501)" |
| I2 | **`is_active_member()` is the only read gate.** Every member-visible table policy (and `board_pulse`) calls it; members have **no** storage policy (the server signs photo URLs only for rows that read returned); revoking a device or a member cuts every read. | `rls.int.test.ts` (matrix + revocation), `scripts/privacy-probe.mjs` |
| I3 | **The YOTIS strict schema + PII guard is the only input path.** Unknown fields are refused, phones / chat links / streets / emails are refused, never rewritten. | `schema.test.ts`, `piiGuard.test.ts`, `yotis.int.test.ts` |
| I4 | **No YOTIS body is logged or stored.** Events carry a reason string; unknown key names are echoed only when they look like a field name. | `yotis.int.test.ts` private-marker probe (responses, every table, console) |
| I5 | **Claims change only through RPCs, atomically.** Two claims at once → exactly one wins, the loser learns who. YOTIS writes never touch `find_state`. | `claims.int.test.ts` (×20 race), `yotis.int.test.ts` "never touch a claim" |
| I6 | **Photos are private.** Bucket `photos` is private, WebP only, written only by the service role; members read only through 1-hour URLs the server signs (service role) for photo rows their RLS read returned — a hidden find's photos are never signed, and objects are never listable. Storage deletes go through `removeUnreferenced` (paths are content hashes). Photo URLs are fetched only from `PHOTO_FETCH_ALLOWLIST`, no redirects, ≤5 MB. | `photos.test.ts`, `signedUrls.test.ts`, `yotis.int.test.ts` photo block, privacy probe |
| I7 | **"Listing found" ≠ "available".** Only `set_availability` by the claimant/owner sets the confirmed mark; YOTIS's `last_seen_live_at` is shown as "נראתה פעילה … · לא אושר מול המוכר". | `format.test.ts` freshness |
| I8 | **Realtime never reads find rows.** Clients listen to `board_pulse` only (a hide fails the member's RLS, so row events would miss it). | `rls.int.test.ts` board_pulse, `e2e-demo.mjs` "hidden by YOTIS → gone" |
| I9 | **Invites are single use, hashed, 48 h.** Only `sha256(token)` is stored; the token is shown once. | `invites.int.test.ts` |
