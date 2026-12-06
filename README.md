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
npm run db:start
npm run db:reset
# .env.local from `npx supabase status` (never commit; names in .env.example)
npm run build && npx next start -H 127.0.0.1 -p 3000
npm run seed:local
```

Checks: `npx tsc --noEmit && npm test && npm run lint && npm run build`, then
`npm run test:int` with the local stack running.

Docs: `docs/setup.md` (owner setup), `docs/handoff-yotis.md` (the API contract for YOTIS),
`docs/yotis-agent-prompt.md` (instructions to paste into YOTIS), `docs/INVARIANTS.md`, `docs/DECISIONS.md`.
