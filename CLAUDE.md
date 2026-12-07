# CLAUDE.md — rehoot / מציאות לדירה

A private Hebrew (RTL) board for 4 roommates. YOTIS (a furniture-scouting agent) posts finds
through an authenticated API; roommates claim, mark and hide them. Next.js 16 on Vercel +
a dedicated Supabase project. Read `AGENTS.md` (Next 16 differs from your training data:
`middleware.ts` is now `proxy.ts`).

Spec: `docs/superpowers/specs/2026-12-06-apartment-finds-design.md` ·
Plan: `docs/superpowers/plans/2026-12-06-apartment-finds.md` ·
Mock (UI source of truth): `docs/mocks/2026-12-06-board-mock.html`. Must-never-break:
`docs/INVARIANTS.md` · past decisions: `docs/DECISIONS.md` · YOTIS: `docs/handoff-yotis.md`.

## Commands

```bash
npm run db:start      # local Supabase (Docker); start dockerd first if needed
npm run db:reset      # re-apply supabase/migrations + seed
npx tsc --noEmit && npm test && npm run lint && npm run build   # the gate
npm run test:int      # integration tests against the local stack
```

## The three foundations (extend them, never copy them)

1. **`is_active_member()`** is the one RLS gate. Every member-visible table's select policy
   uses it; no second membership check anywhere.
2. **One writer per table.** `finds`, `needs`: YOTIS only, through service-role RPCs (`yotis_*`).
   `find_photos`: `photos_replace_yotis` / `photos_add_member` (service role, after the route checked
   the caller). `find_state`: roommates only, through security-definer RPCs (`claim_find`,
   `release_find`, `set_*`). Clients never write tables directly. Realtime listens to
   `board_pulse` only (a hide fails RLS, so row events would miss it).
3. **`src/lib/yotis/schema.ts` + `src/lib/yotis/piiGuard.ts`** are the one input contract for YOTIS.
   Every field YOTIS sends passes zod `.strict()` and the PII guard before it is stored.

## Hard rules

- Hebrew RTL always: `dir="rtl"`, logical CSS (`inset-inline`, `margin-inline`), no `left/right`.
- Privileged keys (`SUPABASE_SERVICE_ROLE_KEY`, `YOTIS_API_KEY`, `CRON_SECRET`) are imported
  only from `server-only` modules, never logged, never returned. `.env*` stays git-ignored.
- Never store or show exact addresses, chat links, message history or raw Location/Details
  text. The PII guard rejects them (and phones) in every field; don't weaken it to pass data.
  The exceptions (owner, 2026-12-07): a seller's phone in `contact.phone` and the pickup address
  in `contact.address` → `find_contacts`, readable by members, deleted on leaving the board or
  after 14 days, shown only as buttons (WhatsApp/call/navigate), never in `finds`, the API reads or
  the logs.
- The board sends nothing: the WhatsApp/call buttons only open the member's own app with
  YOTIS's draft typed in. "Listing found" ≠ "available".
- No stock or AI photos: a find without a photo shows the honest "אין תמונה" state.
- Photos: only from `PHOTO_FETCH_ALLOWLIST` hosts, re-encoded to WebP by sharp, private bucket,
  served by signed URLs.
- No paid plan upgrades, no real invites sent, without the owner's approval.
- Sample data is always labeled "דוגמה".
- Don't claim live sync/login/deploy works until verified on the real project.

## Workflow

Brainstorm → plan → build → `senior-code-review` rounds → reflect note in `.reflect/` →
push to the session branch. No PR unless the owner asks.
