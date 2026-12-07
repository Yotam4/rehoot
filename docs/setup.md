# Setup (owner steps)

Everything below is free tier. Nothing here needs a paid plan.

## 1. Supabase (project `rgpkhfcifqsvrnijameb`, free org `rehoot`)

1. In claude.ai → Settings → Connectors → Supabase, reconnect and grant the **`rehoot`**
   organization (today the connector only sees another org, so Claude could not apply anything).
2. Apply the migrations in `supabase/migrations/` in order. Either:
   - `npx supabase link --project-ref rgpkhfcifqsvrnijameb` then `npx supabase db push`, or
   - ask Claude (once the connector sees the org) to apply them one by one.
   `supabase/seed.sql` is **local only**: never run it on the hosted project.
   **Done 2026-12-07** through the Supabase connector (recorded as `core`, `rpcs`, `yotis`, `storage`,
   `board_pulse` with apply-time versions, so `supabase db push` would try to re-apply them: apply new
   migrations the same way, never `db push`). Every function body was checked against these files.
3. Dashboard → Authentication → Sign In / Providers → **Allow anonymous sign-ins: on**. Keep the
   default rate limits. (Anonymous users see nothing until they redeem an invite.)
4. Dashboard → Project Settings → API: copy the Project URL, the anon/publishable key and the
   service role key for step 2. The service role key goes only into Vercel.

## 2. Vercel (Hobby)

1. New project from GitHub `Yotam4/rehoot`, framework Next.js, root `/`.
2. Environment variables (Production + Preview):

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | service role key (secret) |
   | `YOTIS_API_KEY` | `openssl rand -hex 32` (secret; the same value goes into YOTIS's Action) |
   | `PHOTO_FETCH_ALLOWLIST` | `cdn.agora.co.il` |
   | `CRON_SECRET` | `openssl rand -hex 32` (Vercel sends it to the daily keep-alive) |
   | `APP_URL` | the production URL, e.g. `https://rehoot.vercel.app` |

3. Deploy. `vercel.json` adds a daily cron (`/api/health`, 05:17 UTC) so the free Supabase project
   never pauses for inactivity.

## 3. First owner and roommates

1. On your own machine:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… APP_URL=https://… npm run bootstrap:owner
   ```
   It prints one link (48 h, single use). Open it on your phone, enter your name. You are the owner.
2. `/owner` → "יצירת קישור לשותף חדש" once per roommate. Send each link yourself; nothing is sent
   automatically. A lost phone: "מכשיר חדש" next to that person, and "ניתוק" for the old device.
3. Check: `node scripts/privacy-probe.mjs $APP_URL $NEXT_PUBLIC_SUPABASE_URL $NEXT_PUBLIC_SUPABASE_ANON_KEY`
   must end with `NO LEAKS`.

## 4. YOTIS

Follow [`yotis-agent-prompt.md`](./yotis-agent-prompt.md): paste the instructions, add the Action from
`$APP_URL/api/yotis/openapi.json` with the `YOTIS_API_KEY` as a Bearer key.

## 5. Optional

Make the GitHub repo private (it holds no secrets, but nothing needs it public).

## Local development

```bash
npm install
nohup dockerd >/dev/null 2>&1 &   # if Docker isn't running (cloud container)
npm run db:start                  # local Supabase; realtime pinned to v2.186.0 (supabase/.temp/realtime-version) because this container has no IPv6
npm run db:reset                  # migrations + seed.sql (test helper only)
# write .env.local from `npx supabase status` (git-ignored; see .env.example for names)
npm run build && npx next start -H 127.0.0.1 -p 3000
npm run seed:local                # 12 labeled sample finds through the real YOTIS API
node --env-file=.env.local scripts/e2e-demo.mjs <screenshot-dir>
```

`next dev` blocks its own dev resources when opened as `127.0.0.1` from a headless browser (no
hydration); use the production server for browser checks.
