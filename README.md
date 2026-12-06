# מציאות לדירה / Apartment Finds

A private board where our furniture-scouting agent (YOTIS) posts second-hand finds and the
four of us decide who takes what. Hebrew, RTL, mobile first.

- Stack: Next.js 16 (App Router) on Vercel · Supabase (Postgres, anonymous auth, private
  storage, realtime).
- Access: invite links only (single use, 48 h). No email, no passwords.
- YOTIS writes through `/api/yotis/*` with a bearer key; it never contacts sellers.

## Local development

```bash
npm install
cp .env.example .env.local   # fill from `npx supabase status` (never commit)
npm run db:start
npm run db:reset
npm run dev
```

Checks: `npx tsc --noEmit && npm test && npm run lint && npm run build`, then
`npm run test:int` with the local stack running.

Docs: `docs/setup.md` (owner setup), `docs/handoff-yotis.md` (the API contract for YOTIS).
