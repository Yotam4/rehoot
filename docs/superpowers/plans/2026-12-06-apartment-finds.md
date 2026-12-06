# מציאות לדירה (Apartment Finds): Implementation Plan

> **For agentic workers:** execute task by task, in order. Steps use checkbox (`- [ ]`) syntax.
> The design source is `docs/superpowers/specs/2026-12-06-apartment-finds-design.md`. The UI
> source is the approved mock, `docs/mocks/2026-12-06-board-mock.html`: port its CSS and
> markup. Do not redesign it.

**Goal:** a private Hebrew RTL board where YOTIS posts furniture finds through an API, and four
roommates claim, track and collect them.

**Architecture:**
- **App:** Next.js 16 App Router on Vercel. Pages are server components that read through the
  member's own Supabase session (RLS does the gating), and client components handle interaction.
- **Writes:** every roommate write is a `security definer` RPC. YOTIS writes through route
  handlers that use the service role, via a service-only RPC.
- **Photos:** a private Storage bucket, served by batch signed URLs.
- **Live updates:** Realtime `postgres_changes` → debounced `router.refresh()`.

**Tech stack:**
- next 16.5, react 19, typescript
- @supabase/supabase-js 2.120, @supabase/ssr 0.12
- zod 4.6, sharp 0.35, sonner 2
- vitest 5
- Supabase CLI 2.65 (local stack in Docker)
- playwright (preinstalled; required as `require('playwright')`, never installed)

## Global Constraints

- Hebrew, `<html lang="he" dir="rtl">`, laid out for a phone first (360×800), touch targets ≥44px,
  one `max-width:440px` column.
- **No design skills** (owner, 2026-12-06): the build follows the approved mock. Plain CSS ported
  from the mock, no Tailwind or shadcn.
- Copy for the user goes through `humanize-he` (a plain-language skill, not a design skill).
  Avoid gendered slashes ("את/ה"); use neutral forms ("אצלך").
- No button messages a seller, posts to WhatsApp, or sends an invite. Invite links are shown
  once, to copy.
- **The repo is public:** no secret in git, ever. Secrets live only in Vercel env / `.env.local`
  (gitignored).
- The service role key is imported only from `src/lib/supabase/admin.ts`, which starts with
  `import "server-only"`.
- Request bodies from YOTIS are never logged or stored. Logs carry a reason string only.
- Free tiers only: Supabase free org `rehoot` (project `rgpkhfcifqsvrnijameb`), Vercel Hobby.
- Every table: RLS enabled, explicit grants, `(select auth.uid())` inside helpers, every policy
  column indexed.
- The local gate before any push: `npx tsc --noEmit`, `npm test`, `npm run lint`, `npm run build`.
  Integration tests also run (`npm run test:int`, which needs the local stack up).

---

## Spec grounding (done before planning)

**Verified:**
- **Local Supabase stack runs here.** `supabase@2.65.0 start` works in Docker. Two caveats:
  - The container has **no IPv6**. The CLI's pinned Realtime `v2.66.2` crashes (`eafnosupport`),
    and pinning `supabase/.temp/realtime-version` = `v2.186.0` fixes it, because that version
    detects IPv6 and falls back to IPv4. The pin is a **local dev file**, committed in
    `supabase/.temp/` with a comment in the README.
  - Exclude `studio,imgproxy,edge-runtime,logflare,vector,supavisor,mailpit` to save resources.
- **Package versions** (npm, 2026-12-06): next 16.5.0, @supabase/supabase-js 2.120.0,
  @supabase/ssr 0.12.7, zod 4.6.7, sharp 0.35.6, sonner 2.0.8, vitest 5.1.2.
- **Notion:** the CRM schema was read (86 rows, all with `מזהה מקור`), and so was the checklist
  `מלאי וציוד לדירה` (`מפתח`, `מצב`, `יעד`, `בבעלות מאומתת`, `קטגוריה` with 6 options). The board
  never reads Notion (decision D2), so no code depends on these names. Only the YOTIS handoff
  does.

**Corrected from the spec:**
- **Drop `INVITE_PEPPER`.** Invite tokens are 24 random bytes from `gen_random_bytes` (192 bits).
  A plain `sha256` stored hash is enough, and keeping the hash inside Postgres means
  `redeem_invite` needs no server secret.
- **Anonymous sign-in is open by design.** Anyone can create an anonymous Supabase user. That
  user reads nothing until `redeem_invite` binds them to a member, and the probes in Task 4 prove
  it. GoTrue's default anonymous rate limit stays on.

**Unverified (checked during the build, not assumed):**
- Next 16 renamed `middleware.ts` → `proxy.ts`. Task 7 checks the installed `next` docs
  (`node_modules/next/dist/docs` or the type of the export) before writing it.
- `sharp` on Vercel's Node runtime: prebuilt binaries are expected. The first preview deploy
  verifies it.
- The live project's settings (anonymous sign-ins enabled, Realtime publication) are applied by
  migration and config **once the Supabase connector can reach the `rehoot` org**. That is
  blocked today ("no permission"), so all verification runs on the local stack.

### Privacy matrix (each cell is a probe in Task 4/6/8)

| Read ↓ / viewer → | No session | Anon user, no invite | Active member | Revoked device | Revoked member | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| `finds` (on_board) | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ |
| `finds` (hidden) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `find_state`, `find_photos`, `needs` | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ |
| `members` (names) | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ |
| `devices`, `invites`, `yotis_events` | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| Storage `photos/*` (direct, signed) | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ |
| An expired signed URL | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Any table INSERT/UPDATE/DELETE | ✗ | ✗ | ✗ (RPC only) | ✗ | ✗ | ✗ (RPC only) |

### Edge cases folded into tasks

- **Find counts and states:** empty board, 1 find, more than 200 finds (bounded read plus a "showing
  the newest 200" line). A find with no photo. A find whose photo import failed. A find with
  `on_board:false` that is re-shared (its claim comes back).
- **Claims:** two claims at once, a claim on a hidden find, a release after collect (refused).
  The owner corrects someone else's claim.
- **Invites:** used twice at once, expired, revoked, a replacement invite for a revoked member
  (refused), a name that is empty or only spaces, a name over 30 characters.
- **YOTIS calls:**
  - a stale `yotis_updated_at`, the same timestamp twice
  - an unknown field
  - a phone number or chat link in text
  - a `photo_url` on a host not in the allowlist, a redirect to another host, a non-image, a file
    over 5 MB
  - more than 4 photos
- **Sessions:** a realtime event while the sheet is open (keep the sheet open, refresh its data).
  An expired signed URL after a long-open tab (refresh re-signs).
- **Reads in flight:** the board is server-rendered, so there is no "0 while loading" state. A
  claim in flight disables only its own button.

## Scale review (`optimize-data`, loaded 2026-12-06)

- **Volumes:**
  - `finds` ≤500 rows over the apartment's lifetime (86 today). `find_state` ≤500.
  - `find_photos` ≤2,000 rows, ≤300 MB in Storage.
  - `members` 4, `devices` ≤10, `invites` ≤20. `needs` ≤300. `yotis_events` capped at 200 by a
    trigger.
- **Board read:** one PostgREST query with embeds, not N+1:
  `finds.select("source_id,title,…, find_state(*), find_photos(storage_path,position)")`
  `.eq("on_board", true).order("created_at", {ascending:false}).limit(200)`, plus the archive at
  `range(0,49)`.
  - Index `finds (on_board, created_at desc)`. `find_state (claimed_by)`, `find_photos
    (source_id, position)`.
  - The `.limit(200)` **is** a cap on a set the UI treats as complete (tab counts, search). Right
    now that is safe (≤500 lifetime, and only active finds count). The board shows "מוצגות 200
    האחרונות" when the cap is hit, and if active finds ever exceed 200 the board switches to
    `fetchAll` paging. That number reverses the decision.
- **Photos:** `createSignedUrls(paths, 3600)`, **one call per render**, not per card.
- **Members:** 4 rows read once per render (names and colors).
- **RLS speed:**
  - Policies call `public.is_active_member()`, which is `STABLE SECURITY DEFINER` and reads
    `devices` by its primary key `auth_user_id`.
  - `devices.member_id` is indexed. `invites.token_hash` is unique (indexed).
- **Caching:** private data, so pages are `dynamic` with `Cache-Control: private, no-store`. No
  CDN tier. Realtime replaces polling, and the handler is **debounced 400 ms** (one refresh per
  burst; P9).
- **Deferred:** a full-text index (an `ilike` over ≤200 rows in memory is enough) and list
  virtualization (≤200 rows). Revisit at more than 2,000 finds.

## File structure

Search for existing foundations: the repo is empty (greenfield). Each concern has one module,
and the UI view modes share one `FindView` props contract.

```
.gitignore  .env.example  README.md  CLAUDE.md  package.json  tsconfig.json  next.config.ts
eslint.config.mjs  vitest.config.ts  vitest.int.config.ts  vercel.json
supabase/config.toml                      local stack + anonymous sign-ins + realtime IPv4
supabase/.temp/realtime-version           v2.186.0 pin (local only, see README)
supabase/migrations/20261206100000_core.sql       enums, tables, indexes, helpers, RLS, grants
supabase/migrations/20261206100100_rpcs.sql       invites, claims, owner RPCs
supabase/migrations/20261206100200_yotis.sql      yotis_upsert_find, yotis_replace_needs, events cap
supabase/migrations/20261206100300_storage.sql    photos bucket + policy, realtime publication
supabase/seed.sql                         labeled sample finds (local only)
scripts/bootstrap-owner.ts                prints the first owner invite link (service role)
scripts/e2e-demo.mjs                      two-session Playwright walkthrough + screenshots
scripts/privacy-probe.mjs                 the matrix against a running deploy
src/app/layout.tsx  src/app/globals.css   RTL shell, Rubik, CSS ported from the mock
src/app/page.tsx                          board (server) → <Board>
src/app/pickup/page.tsx  src/app/owner/page.tsx  src/app/join/[token]/page.tsx
src/app/api/yotis/finds/[sourceId]/route.ts   PUT / GET / DELETE
src/app/api/yotis/needs/route.ts              PUT
src/app/api/yotis/openapi.json/route.ts       OpenAPI 3.1 for the ChatGPT Action
src/app/api/photos/[sourceId]/route.ts        member photo upload
src/app/api/health/route.ts                   daily cron keep-alive
src/proxy.ts (or middleware.ts, see Task 7)  session refresh
src/lib/supabase/{server,browser,admin}.ts
src/lib/yotis/{schema,piiGuard,auth,photos,events}.ts
src/lib/board/{types,load,filters,format}.ts
src/lib/members.ts                        member color + initials (one source)
src/components/board/{Board,FindCard,FindTile,FindRow,ClaimControl,FindSheet,PhotoViewer,BoardBar}.tsx
src/components/{BottomNav,PrivateNotice,OwnerPanel,PickupList,JoinForm}.tsx
tests/integration/{helpers,rls,invites,claims,yotis,photos}.test.ts
docs/setup.md  docs/handoff-yotis.md  docs/INVARIANTS.md  docs/DECISIONS.md
```

**Foundations (they get a CLAUDE.md "Hard rules" entry):**
1. **One writer per table** (`finds`/`needs` = YOTIS, `find_state` = roommate RPCs).
2. `is_active_member()` is the single gate.
3. The YOTIS strict schema is the single input boundary.

These become INVARIANTS rows (I1–I6) in Task 11.

---

### Task 1: Scaffold the app and its gate

**Files:** create `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`,
`vitest.config.ts`, `.gitignore`, `.env.example`, `src/app/layout.tsx`, `src/app/globals.css`,
`src/app/page.tsx` (placeholder), `CLAUDE.md`, `README.md`.

- [ ] `npx create-next-app@16.5.0 . --ts --eslint --app --src-dir --no-tailwind --import-alias "@/*" --use-npm`
  inside a temp dir, then move the files into the repo root (it is non-empty: `docs/` exists).
- [ ] Add deps: `npm i @supabase/supabase-js@2.120.0 @supabase/ssr@0.12.7 zod@4.6.7 sharp@0.35.6 sonner@2.0.8 server-only`.
  Add dev deps: `npm i -D vitest@5.1.2 @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom tsx`.
- [ ] Scripts: `"test": "vitest run"`, `"test:int": "vitest run -c vitest.int.config.ts"`,
  `"lint": "eslint ."`, `"db:start": "supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,mailpit"`,
  `"db:reset": "supabase db reset"`. Add `supabase@2.65.0` as a dev dep.
- [ ] `.gitignore`: add `.env*.local`, `.env`, `supabase/.temp/*` but `!supabase/.temp/realtime-version`.
- [ ] `.env.example` (names only): `NEXT_PUBLIC_SUPABASE_URL=`, `NEXT_PUBLIC_SUPABASE_ANON_KEY=`,
  `SUPABASE_SERVICE_ROLE_KEY=`, `YOTIS_API_KEY=`, `PHOTO_FETCH_ALLOWLIST=cdn.agora.co.il`, `CRON_SECRET=`.
- [ ] `layout.tsx`: `<html lang="he" dir="rtl">`, Rubik via `next/font/google` (subsets
  `["hebrew","latin"]`, weights 400/500/600/700), `<Toaster dir="rtl" position="bottom-center" />`
  from sonner, `metadata.robots = { index:false, follow:false }`.
- [ ] `globals.css`: copy the mock's `<style>` block verbatim (tokens and classes), minus the
  `.demo` rules.
- [ ] `CLAUDE.md` (≤80 lines): what this is, the commands, the hard rules (the Global Constraints
  above plus the 3 foundations), and where to look (spec, plan, mock, setup, handoff).
- [ ] A smoke test `src/lib/smoke.test.ts` that asserts `1+1===2`, so the vitest wiring is proven.
- [ ] Run the gate: `npx tsc --noEmit && npm test && npm run lint && npm run build`. All green.
- [ ] Commit `chore: scaffold Next.js app, tooling and gate`.

### Task 2: Local Supabase + core schema, helpers, RLS

**Files:** `supabase/config.toml`, `supabase/.temp/realtime-version`,
`supabase/migrations/20261206100000_core.sql`, `vitest.int.config.ts`,
`tests/integration/helpers.ts`, `tests/integration/rls.test.ts`.

- [ ] `npx supabase init`. In `config.toml`: `project_id = "rehoot"`; `[auth]
  enable_anonymous_sign_ins = true`; `[auth] site_url = "http://127.0.0.1:3000"`; `[realtime]
  ip_version = "IPv4"`. Write `v2.186.0` to `supabase/.temp/realtime-version`.
- [ ] Write the migration:

```sql
create extension if not exists pgcrypto with schema extensions;

create type public.find_category as enum ('bedrooms','living','kitchen','utility','music','decor');
create type public.find_area as enum ('tel_aviv','hod_hasharon','hadera','other');
create type public.car_fit as enum ('car','maybe','van');
create type public.find_status as enum ('active','collected','not_relevant');
create type public.find_destination as enum ('shared','room');

create table public.members (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 30),
  is_owner boolean not null default false,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists members_one_owner on public.members (is_owner) where is_owner;

create table public.devices (
  auth_user_id uuid primary key references auth.users (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  label text check (char_length(label) <= 40),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists devices_member_idx on public.devices (member_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  member_id uuid references public.members (id) on delete cascade,
  is_owner_invite boolean not null default false,
  created_by uuid references public.members (id),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.finds (
  source_id text primary key check (source_id ~ '^[A-Za-z0-9._:-]{1,80}$'),
  title text not null check (char_length(title) between 1 and 140),
  price_ils integer check (price_ils >= 0),
  city text check (char_length(city) <= 40),
  area public.find_area not null default 'other',
  category public.find_category not null,
  dimensions text check (char_length(dimensions) <= 60),
  condition_note text check (char_length(condition_note) <= 200),
  to_check text check (char_length(to_check) <= 200),
  pickup_note text check (char_length(pickup_note) <= 120),
  car_fit public.car_fit,
  floor smallint check (floor between -3 and 60),
  elevator boolean,
  needs_disassembly boolean,
  condition_score smallint check (condition_score between 1 and 10),
  condition_reason text check (char_length(condition_reason) <= 120),
  worth_score smallint check (worth_score between 1 and 10),
  worth_reason text check (char_length(worth_reason) <= 120),
  est_new_price_ils integer check (est_new_price_ils >= 0),
  brand_model text check (char_length(brand_model) <= 60),
  age_years smallint check (age_years between 0 and 100),
  standout boolean not null default false,
  need_key text check (char_length(need_key) <= 60),
  listing_url text not null check (listing_url ~ '^https://'),
  source_site text not null check (char_length(source_site) <= 30),
  listed_at timestamptz,
  last_seen_live_at timestamptz,
  pickup_deadline date,
  on_board boolean not null default true,
  yotis_updated_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finds_condition_reason check (condition_score is null or condition_reason is not null),
  constraint finds_worth_reason check (worth_score is null or worth_reason is not null)
);
create index if not exists finds_board_idx on public.finds (on_board, created_at desc);

create table public.find_photos (
  source_id text not null references public.finds (source_id) on delete cascade,
  position smallint not null check (position between 0 and 3),
  storage_path text not null,
  origin text not null check (origin in ('yotis','member_upload')),
  uploaded_by uuid references public.members (id),
  created_at timestamptz not null default now(),
  primary key (source_id, position)
);

create table public.find_state (
  source_id text primary key references public.finds (source_id) on delete cascade,
  claimed_by uuid references public.members (id),
  claimed_at timestamptz,
  destination public.find_destination,
  destination_member uuid references public.members (id),
  status public.find_status not null default 'active',
  availability_confirmed_at timestamptz,
  confirmed_by uuid references public.members (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id)
);
create index if not exists find_state_claimed_idx on public.find_state (claimed_by);

create table public.needs (
  key text primary key check (char_length(key) between 1 and 60),
  name text not null check (char_length(name) between 1 and 60),
  category public.find_category,
  status text not null check (status in ('נדרש','אופציונלי','בירור','הושלם','הצעה','לא נדרש')),
  target integer not null default 1 check (target >= 0),
  owned integer not null default 0 check (owned >= 0),
  updated_at timestamptz not null default now()
);

create table public.yotis_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  endpoint text not null,
  source_id text,
  outcome text not null check (outcome in ('ok','ignored_stale','rejected')),
  reason text check (char_length(reason) <= 200)
);
create index if not exists yotis_events_at_idx on public.yotis_events (at desc);

-- the single gate
create or replace function public.current_member_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select d.member_id from public.devices d join public.members m on m.id = d.member_id
  where d.auth_user_id = (select auth.uid()) and d.revoked_at is null and m.revoked_at is null
$$;
create or replace function public.is_active_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_member_id() is not null
$$;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select m.is_owner from public.members m where m.id = public.current_member_id()), false)
$$;

alter table public.members enable row level security;
alter table public.devices enable row level security;
alter table public.invites enable row level security;
alter table public.finds enable row level security;
alter table public.find_photos enable row level security;
alter table public.find_state enable row level security;
alter table public.needs enable row level security;
alter table public.yotis_events enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.members, public.devices, public.invites, public.finds, public.find_photos,
  public.find_state, public.needs, public.yotis_events to authenticated;

create policy members_read on public.members for select to authenticated using ((select public.is_active_member()));
create policy finds_read on public.finds for select to authenticated using (on_board and (select public.is_active_member()));
create policy photos_read on public.find_photos for select to authenticated using ((select public.is_active_member())
  and exists (select 1 from public.finds f where f.source_id = find_photos.source_id and f.on_board));
create policy state_read on public.find_state for select to authenticated using ((select public.is_active_member()));
create policy needs_read on public.needs for select to authenticated using ((select public.is_active_member()));
create policy devices_owner on public.devices for select to authenticated using ((select public.is_owner()));
create policy invites_owner on public.invites for select to authenticated using ((select public.is_owner()));
create policy events_owner on public.yotis_events for select to authenticated using ((select public.is_owner()));

revoke execute on function public.current_member_id(), public.is_active_member(), public.is_owner() from public, anon;
grant execute on function public.current_member_id(), public.is_active_member(), public.is_owner() to authenticated;
```

- [ ] Write `tests/integration/helpers.ts`. It reads the local URL and keys from `npx supabase status
  -o json`, run once in `globalSetup` (the keys never print). It exports:
  - `admin()` (a service client)
  - `anonVisitor()` (no session)
  - `anonUser()` (calls `signInAnonymously`)
  - `memberClient(name, {owner?})`: makes an invite through the admin SQL path, then has an anon
    user redeem it. This needs Task 3. Until then, insert members and devices with `admin()`.
  - `resetDb()` (truncates the app tables through the admin client's RPC `test_truncate`, which
    exists only in `supabase/seed.sql`, never in a migration)
- [ ] Write `tests/integration/rls.test.ts` (failing first, before the migration). These are the
  matrix rows for tables:
  - A visitor with no session and an anon user with no invite each get `[]` from every table.
  - An active member reads `finds` (`on_board` only) and does not see a hidden find.
  - A member gets `[]` from `devices`/`invites`/`yotis_events`. The owner gets rows.
  - Revoke the device → the member gets `[]`. Revoke the member → `[]`.
  - A member's `insert` into `finds` and `update` on `find_state` both error with `42501`.
- [ ] `npm run db:start && npx supabase db reset && npm run test:int -- rls`, then green.
- [ ] Commit `feat(db): core schema, single member gate, RLS + matrix tests`.

### Task 3: Invites and devices (RPCs)

**Files:** `supabase/migrations/20261206100100_rpcs.sql` (invite part),
`tests/integration/invites.test.ts`, `scripts/bootstrap-owner.ts`.

```sql
create or replace function public.redeem_invite(p_token text, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_inv public.invites; v_member uuid; v_name text := btrim(coalesce(p_display_name,''));
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  update public.invites set used_at = now(), used_by = v_uid
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and used_at is null and revoked_at is null and expires_at > now()
  returning * into v_inv;
  if not found then raise exception 'invite_invalid' using errcode = 'P0001'; end if;
  if v_inv.member_id is null then
    if char_length(v_name) not between 1 and 30 then raise exception 'name_invalid' using errcode = '22023'; end if;
    insert into public.members (display_name, is_owner) values (v_name, v_inv.is_owner_invite) returning id into v_member;
  else
    select id into v_member from public.members where id = v_inv.member_id and revoked_at is null;
    if v_member is null then raise exception 'invite_invalid' using errcode = 'P0001'; end if;
  end if;
  insert into public.devices (auth_user_id, member_id) values (v_uid, v_member)
  on conflict (auth_user_id) do update set member_id = excluded.member_id, revoked_at = null, last_seen_at = now();
  return v_member;
end $$;

create or replace function public.owner_create_invite(p_member uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.invites (token_hash, member_id, created_by, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), p_member, public.current_member_id(), now() + interval '48 hours');
  return v_token;  -- shown once; only the hash is stored
end $$;

create or replace function public.owner_revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.invites set revoked_at = now() where id = p_invite and used_at is null;
end $$;

create or replace function public.owner_revoke_device(p_auth_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_auth_user = (select auth.uid()) then raise exception 'cannot_revoke_self' using errcode = '22023'; end if;
  update public.devices set revoked_at = now() where auth_user_id = p_auth_user;
end $$;

create or replace function public.owner_revoke_member(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_member = public.current_member_id() then raise exception 'cannot_revoke_self' using errcode = '22023'; end if;
  update public.members set revoked_at = now() where id = p_member;
  update public.invites set revoked_at = now() where member_id = p_member and used_at is null;
end $$;

-- service-only: the first owner invite (bootstrap script)
create or replace function public.bootstrap_owner_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if exists (select 1 from public.members where is_owner and revoked_at is null) then
    raise exception 'owner_exists' using errcode = 'P0001'; end if;
  insert into public.invites (token_hash, is_owner_invite, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), true, now() + interval '48 hours');
  return v_token;
end $$;

revoke execute on function public.redeem_invite(text,text), public.owner_create_invite(uuid), public.owner_revoke_invite(uuid),
  public.owner_revoke_device(uuid), public.owner_revoke_member(uuid), public.bootstrap_owner_invite() from public, anon;
grant execute on function public.redeem_invite(text,text), public.owner_create_invite(uuid), public.owner_revoke_invite(uuid),
  public.owner_revoke_device(uuid), public.owner_revoke_member(uuid) to authenticated;
grant execute on function public.bootstrap_owner_invite() to service_role;
```

- [ ] Tests (written first):
  - A redeem returns the member, and the device can read.
  - A second redeem of the same token → `invite_invalid`.
  - **`Promise.all` of 2 redeems of one token → exactly 1 fulfilled.**
  - An expired invite (admin sets `expires_at` in the past) → invalid. A revoked invite → invalid.
  - A replacement invite for a revoked member → invalid.
  - Names `""`, `"   "` and 31 characters → `name_invalid`, **and the invite is still unused**
    (the transaction rolled back).
  - A non-owner calling `owner_create_invite` → `forbidden`.
  - `bootstrap_owner_invite` when an owner exists → `owner_exists`. An anon or authenticated
    client cannot execute it.
- [ ] `scripts/bootstrap-owner.ts`: reads `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
  and `APP_URL` from the env. It calls `bootstrap_owner_invite` and prints `APP_URL/join/<token>`
  **to stdout only**. It never writes a file or a log.
- [ ] Green, then commit `feat(db): single-use expiring invites, devices, owner revoke`.

### Task 4: Claims and pickup statuses (RPCs)

**Files:** append to `20261206100100_rpcs.sql`; `tests/integration/claims.test.ts`.

```sql
create or replace function public._ensure_state(p_source_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.finds where source_id = p_source_id and on_board) then
    raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.find_state (source_id) values (p_source_id) on conflict do nothing;
end $$;

create or replace function public.claim_find(p_source_id text) returns public.find_state
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_member_id(); v_row public.find_state; v_holder text;
begin
  if v_me is null then raise exception 'not_member' using errcode = '42501'; end if;
  perform public._ensure_state(p_source_id);
  update public.find_state set claimed_by = v_me, claimed_at = now(), updated_at = now(), updated_by = v_me
   where source_id = p_source_id and claimed_by is null and status = 'active'
  returning * into v_row;
  if not found then
    select m.display_name into v_holder from public.find_state s join public.members m on m.id = s.claimed_by where s.source_id = p_source_id;
    raise exception 'already_claimed' using errcode = 'P0001', detail = coalesce(v_holder, '');
  end if;
  return v_row;
end $$;

-- claimant or owner only
create or replace function public._can_edit(p_source_id text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_member_id(); v_holder uuid;
begin
  if v_me is null then raise exception 'not_member' using errcode = '42501'; end if;
  perform public._ensure_state(p_source_id);
  select claimed_by into v_holder from public.find_state where source_id = p_source_id for update;
  if v_holder is distinct from v_me and not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  return v_me;
end $$;

create or replace function public.release_find(p_source_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public._can_edit(p_source_id);
begin
  update public.find_state set claimed_by = null, claimed_at = null, destination = null, destination_member = null,
    availability_confirmed_at = null, confirmed_by = null, updated_at = now(), updated_by = v_me
   where source_id = p_source_id and status = 'active';
  if not found then raise exception 'not_active' using errcode = 'P0001'; end if;
end $$;

create or replace function public.set_find_status(p_source_id text, p_status public.find_status) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public._can_edit(p_source_id);
begin
  if p_status = 'active' and not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.find_state set status = p_status, updated_at = now(), updated_by = v_me where source_id = p_source_id;
end $$;

create or replace function public.set_destination(p_source_id text, p_destination public.find_destination) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public._can_edit(p_source_id);
begin
  update public.find_state set destination = p_destination,
    destination_member = case when p_destination = 'room' then claimed_by end,
    updated_at = now(), updated_by = v_me
   where source_id = p_source_id and claimed_by is not null;
  if not found then raise exception 'not_claimed' using errcode = 'P0001'; end if;
end $$;

create or replace function public.set_availability(p_source_id text, p_confirmed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public._can_edit(p_source_id);
begin
  update public.find_state set availability_confirmed_at = case when p_confirmed then now() end,
    confirmed_by = case when p_confirmed then v_me end, updated_at = now(), updated_by = v_me
   where source_id = p_source_id and claimed_by is not null;
  if not found then raise exception 'not_claimed' using errcode = 'P0001'; end if;
end $$;

-- owner: hand a claim to someone else or clear it (the "fix a mistake" path)
create or replace function public.owner_set_claim(p_source_id text, p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public._ensure_state(p_source_id);
  update public.find_state set claimed_by = p_member, claimed_at = case when p_member is null then null else now() end,
    status = 'active', updated_at = now(), updated_by = public.current_member_id() where source_id = p_source_id;
end $$;
```

- [ ] `revoke … from public, anon; grant execute … to authenticated` for each, as in Task 3.
  `_ensure_state` and `_can_edit` are **not** granted to anyone (they are only called inside the
  definer functions).
- [ ] Tests (first):
  - **`Promise.all` of 2 claims by different members → exactly 1 fulfilled.** The loser's error
    has `code:'P0001'`, message `already_claimed` and detail = the winner's name. Run it 20 times
    in a loop to shake out races.
  - Claiming a hidden find → `not_found`.
  - A non-claimant release → `forbidden`. The owner's release works.
  - Release after `collected` → `not_active`.
  - `set_destination('room')` sets `destination_member` = the claimant.
  - `set_availability` stamps it, and `false` clears it.
  - A member's `set_find_status(...,'active')` → `forbidden`. The owner's works.
  - `owner_set_claim` moves a claim.
  - Calling `_can_edit` directly → permission denied.
- [ ] Green, then commit `feat(db): atomic claims, statuses, destination, availability, owner fix`.

### Task 5: YOTIS input boundary (schema, PII guard, auth, upsert RPC, routes)

**Files:** `src/lib/yotis/{schema,piiGuard,auth,events}.ts` + `.test.ts` each,
`supabase/migrations/20261206100200_yotis.sql`, `src/lib/supabase/admin.ts`,
`src/app/api/yotis/finds/[sourceId]/route.ts`, `src/app/api/yotis/needs/route.ts`,
`src/app/api/yotis/openapi.json/route.ts`, `tests/integration/yotis.test.ts`.

- [ ] `schema.ts`, the single boundary (zod 4, every object `.strict()`):

```ts
import { z } from "zod";
const t = (max: number) => z.string().trim().min(1).max(max);
export const CATEGORY = ["bedrooms","living","kitchen","utility","music","decor"] as const;
export const AREA = ["tel_aviv","hod_hasharon","hadera","other"] as const;
const photo = z.union([
  z.object({ data: z.string().max(7_000_000) }).strict(),          // base64, ≤5 MB decoded
  z.object({ url: z.url({ protocol: /^https$/ }) }).strict(),
]);
export const FindInput = z.object({
  title: t(140), price_ils: z.int().min(0).nullable().optional(), city: t(40).nullable().optional(),
  area: z.enum(AREA).default("other"), category: z.enum(CATEGORY),
  dimensions: t(60).nullable().optional(), condition_note: t(200).nullable().optional(),
  to_check: t(200).nullable().optional(), pickup_note: t(120).nullable().optional(),
  car_fit: z.enum(["car","maybe","van"]).nullable().optional(),
  floor: z.int().min(-3).max(60).nullable().optional(), elevator: z.boolean().nullable().optional(),
  needs_disassembly: z.boolean().nullable().optional(),
  condition_score: z.int().min(1).max(10).nullable().optional(), condition_reason: t(120).nullable().optional(),
  worth_score: z.int().min(1).max(10).nullable().optional(), worth_reason: t(120).nullable().optional(),
  est_new_price_ils: z.int().min(0).nullable().optional(), brand_model: t(60).nullable().optional(),
  age_years: z.int().min(0).max(100).nullable().optional(), standout: z.boolean().default(false),
  need_key: t(60).nullable().optional(),
  listing_url: z.url({ protocol: /^https$/ }), source_site: t(30),
  listed_at: z.iso.datetime({ offset: true }).nullable().optional(),
  last_seen_live_at: z.iso.datetime({ offset: true }).nullable().optional(),
  pickup_deadline: z.iso.date().nullable().optional(),
  on_board: z.boolean().default(true),
  yotis_updated_at: z.iso.datetime({ offset: true }),
  photos: z.array(photo).max(4).optional(),
}).strict()
  .refine(v => v.condition_score == null || v.condition_reason, { path: ["condition_reason"], message: "required with condition_score" })
  .refine(v => v.worth_score == null || v.worth_reason, { path: ["worth_reason"], message: "required with worth_score" });
export const NeedsInput = z.object({ needs: z.array(z.object({
  key: t(60), name: t(60), category: z.enum(CATEGORY).nullable().optional(),
  status: z.enum(["נדרש","אופציונלי","בירור","הושלם","הצעה","לא נדרש"]),
  target: z.int().min(0).default(1), owned: z.int().min(0).default(0),
}).strict()).max(300) }).strict();
export const SourceId = z.string().regex(/^[A-Za-z0-9._:-]{1,80}$/);
```

- [ ] `schema.test.ts`:
  - An unknown top-level key (`address`) → an error whose path is `["address"]`.
  - An unknown key inside a photo → an error.
  - `http://` URL → an error. 5 photos → an error.
  - A score without its reason → an error.
  - A minimal valid payload passes, and the defaults are applied.
- [ ] `piiGuard.ts`: `findPii(input): {field, kind} | null`. It scans every string field (title,
  notes, reasons, city, dimensions, brand, `need_key`) for:
  - `phone`: `/(?:\+?972[\s-]?|0)(?:5\d|[2-489]|7\d)(?:[\s-]?\d){7}/`
  - `chat_link`: `/(wa\.me|whatsapp\.com|t\.me\/|telegram\.me)/i`
  - `street`: `/(רחוב|רח['׳]|שד['׳]|שדרות|שד\.)\s*[^\s\d]{2,}\s+\d{1,4}/`
  - `email`: `/\S+@\S+\.\S+/`

  It also checks that the `listing_url` host is not a WhatsApp or Telegram host.

  `piiGuard.test.ts`, written by spelling variants the guard's author did NOT write first
  (mutation discipline):
  - **Phones:** `052-1234567`, `+972 52 123 4567`, `0521234567`, `03-6123456`.
  - **Chat links:** `chat.whatsapp.com/abc`, `https://wa.me/972...`, `t.me/foo`.
  - **Streets:** `רחוב הרצל 12`, `רח׳ דיזנגוף 100`, `שד' רוטשילד 5`.
  - **Must pass (no false positives):** `"200×90×85 ס״מ"`, `"קומה 3 בלי מעלית"`, `"דגם RT45, 6 שנים"`,
    `"מחיר ₪600"`.
- [ ] `auth.ts`: `isYotis(req)` compares `Authorization: Bearer <key>` with `YOTIS_API_KEY` using
  `crypto.timingSafeEqual` on sha256 digests (equal length). If the env var is empty → always
  false. Test: right key, wrong key, missing header, empty env.
- [ ] `admin.ts`: `import "server-only"`. `createClient(url, SUPABASE_SERVICE_ROLE_KEY, { auth:
  { persistSession:false } })`. `events.ts`: `logEvent(endpoint, source_id, outcome, reason)`
  inserts into `yotis_events` and catches its own errors. **Never pass a body.**
- [ ] Migration `20261206100200_yotis.sql`:

```sql
create or replace function public.yotis_upsert_find(p jsonb) returns text   -- 'ok' | 'ignored_stale'
language plpgsql security definer set search_path = '' as $$
declare r public.finds; v_hit text;
begin
  r := jsonb_populate_record(null::public.finds, p);
  insert into public.finds as f (source_id,title,price_ils,city,area,category,dimensions,condition_note,to_check,pickup_note,
    car_fit,floor,elevator,needs_disassembly,condition_score,condition_reason,worth_score,worth_reason,est_new_price_ils,
    brand_model,age_years,standout,need_key,listing_url,source_site,listed_at,last_seen_live_at,pickup_deadline,on_board,yotis_updated_at)
  values (r.source_id,r.title,r.price_ils,r.city,coalesce(r.area,'other'),r.category,r.dimensions,r.condition_note,r.to_check,r.pickup_note,
    r.car_fit,r.floor,r.elevator,r.needs_disassembly,r.condition_score,r.condition_reason,r.worth_score,r.worth_reason,r.est_new_price_ils,
    r.brand_model,r.age_years,coalesce(r.standout,false),r.need_key,r.listing_url,r.source_site,r.listed_at,r.last_seen_live_at,r.pickup_deadline,
    coalesce(r.on_board,true),r.yotis_updated_at)
  on conflict (source_id) do update set
    title=excluded.title, price_ils=excluded.price_ils, city=excluded.city, area=excluded.area, category=excluded.category,
    dimensions=excluded.dimensions, condition_note=excluded.condition_note, to_check=excluded.to_check, pickup_note=excluded.pickup_note,
    car_fit=excluded.car_fit, floor=excluded.floor, elevator=excluded.elevator, needs_disassembly=excluded.needs_disassembly,
    condition_score=excluded.condition_score, condition_reason=excluded.condition_reason, worth_score=excluded.worth_score,
    worth_reason=excluded.worth_reason, est_new_price_ils=excluded.est_new_price_ils, brand_model=excluded.brand_model,
    age_years=excluded.age_years, standout=excluded.standout, need_key=excluded.need_key, listing_url=excluded.listing_url,
    source_site=excluded.source_site, listed_at=excluded.listed_at, last_seen_live_at=excluded.last_seen_live_at,
    pickup_deadline=excluded.pickup_deadline, on_board=excluded.on_board, yotis_updated_at=excluded.yotis_updated_at, updated_at=now()
  where f.yotis_updated_at < excluded.yotis_updated_at
  returning 'ok' into v_hit;
  return coalesce(v_hit, 'ignored_stale');
end $$;

create or replace function public.yotis_hide_find(p_source_id text, p_at timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.finds set on_board = false, yotis_updated_at = p_at, updated_at = now()
   where source_id = p_source_id and yotis_updated_at < p_at;
  return case when found then 'ok' else 'ignored_stale' end;
end $$;

create or replace function public.yotis_replace_needs(p jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.needs where true;
  insert into public.needs (key,name,category,status,target,owned)
  select x.key, x.name, x.category, x.status, coalesce(x.target,1), coalesce(x.owned,0)
  from jsonb_populate_recordset(null::public.needs, p) x;
  get diagnostics n = row_count; return n;
end $$;

create or replace function public._cap_yotis_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.yotis_events where id < (select min(id) from (select id from public.yotis_events order by id desc limit 200) k);
  return null;
end $$;
create trigger yotis_events_cap after insert on public.yotis_events for each statement execute function public._cap_yotis_events();

revoke execute on function public.yotis_upsert_find(jsonb), public.yotis_hide_find(text,timestamptz), public.yotis_replace_needs(jsonb)
  from public, anon, authenticated;
grant execute on function public.yotis_upsert_find(jsonb), public.yotis_hide_find(text,timestamptz), public.yotis_replace_needs(jsonb) to service_role;
```

- [ ] `finds/[sourceId]/route.ts` (Node runtime, `dynamic = "force-dynamic"`). **PUT** runs these
  steps in order:
  1. `isYotis` fails → 401 `{error:"unauthorized"}`, and log a rejection (reason `bad_key`, no
     body).
  2. `SourceId` parse fails → 400.
  3. The body is >8 MB → 413.
  4. `FindInput.safeParse` fails → 400 `{error:"invalid", field:<path>, message}`, and log
     `rejected` with reason = `invalid:<path>` (or `unknown_field:<key>` for a strict error).
  5. `findPii` → 400 `{error:"private_data", field, kind}`, logged.
  6. RPC `yotis_upsert_find({...data, source_id})` with `photos` stripped.
  7. If `ok` and `photos` is present → `importPhotos` (Task 6).
  8. Respond `{outcome, source_id, photos_saved, warnings}` and log it.

  **GET** → returns the stored row (service client) or 404. **DELETE** → `yotis_hide_find(id,
  now())`. Every response sets `Cache-Control: no-store`.
- [ ] `needs/route.ts` **PUT**: auth, then `NeedsInput`, then the PII guard on `name`, then
  `yotis_replace_needs`.
- [ ] `openapi.json/route.ts`: an OpenAPI 3.1 document hand-built from the same enums (import
  `CATEGORY`/`AREA` from `schema.ts`, so there is one source). It has bearer auth, the 4
  operations, and `additionalProperties:false` on every object. It is public (it has no data).
- [ ] `tests/integration/yotis.test.ts` starts `next start` on port 3100 (`globalSetup` builds
  once), with `.env.test.local` from the local stack. Tests:
  - No key or a wrong key → 401.
  - PUT valid → `ok`. GET returns it.
  - **PUT the same source with a changed price and a later timestamp → 1 row, new price.**
  - PUT an older timestamp → `ignored_stale`, the row is unchanged. The same timestamp →
    `ignored_stale`.
  - A member claims, then YOTIS PUTs → `find_state.claimed_by` is unchanged.
  - DELETE → the member board read no longer returns it. PUT `on_board:true` later → it is back
    and **the claim is still there**.
  - `address` field → 400 `unknown_field:address`, **0 rows**.
  - A phone number in `condition_note` → 400 `private_data`.
  - A rejected payload carrying the marker `PRIVATE-MARKER-7f3a` → the marker appears in no
    response body, no `yotis_events.reason`, no table (an `ilike` scan over the text columns
    through admin), and **not in the captured stdout and stderr of the `next start` process**.
  - The needs PUT replaces the whole set.
- [ ] Green (unit + integration), then commit `feat(api): YOTIS write API with strict schema, PII guard, stale-safe upsert`.

### Task 6: Photos (Storage, import, member upload)

**Files:** `supabase/migrations/20261206100300_storage.sql`, `src/lib/yotis/photos.ts` +
`photos.test.ts`, `src/app/api/photos/[sourceId]/route.ts`, `tests/integration/photos.test.ts`.

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/webp'])
on conflict (id) do update set public = false;
create policy photos_member_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select public.is_active_member()));
-- no insert/update/delete policy: only the service role writes objects

alter publication supabase_realtime add table public.finds, public.find_state, public.find_photos;
```

- [ ] `photos.ts`:
  - `importPhotos(sourceId, photos, {allowlist, fetchImpl})`. For each item:
    - `{data}` → base64 decode, ≤5 MB.
    - `{url}` → the host must be **exactly** in `PHOTO_FETCH_ALLOWLIST`. `fetch` with
      `redirect:"manual"` (a 3xx → warning `redirect_blocked`), no cookies or credentials, an
      `AbortSignal.timeout(8000)`, and a streamed size cap of 5 MB. The `content-type` must start
      with `image/`.
  - Then `sharp(buf).rotate().resize({ width:1200, height:1200, fit:"inside", withoutEnlargement:true }).webp({ quality:78 })`.
    A sharp failure → warning `not_an_image`.
  - Upload to `photos/<sourceId>/<position>-<sha8>.webp` with the service client. Replace the
    `find_photos` rows of origin `yotis`, keep member uploads, cap the total at 4 (YOTIS photos
    first), and delete the replaced objects.
  - Returns `{saved, warnings[]}`. **It never throws to the route:** a photo failure never fails
    the find.
- [ ] `photos.test.ts` (unit, with an injected `fetchImpl` and a tiny generated PNG via sharp):
  - A host not in the allowlist → `host_not_allowed`. A subdomain trick (`cdn.agora.co.il.evil.com`)
    → refused.
  - A 302 → `redirect_blocked`. `text/html` → `not_image`. 6 MB → `too_large`.
  - A valid PNG → WebP ≤1200px.
- [ ] `api/photos/[sourceId]/route.ts` POST (multipart `file`): the member's own session client
  must pass `is_active_member` (RPC call), and the find must be `on_board`. The number of existing
  photos must be <4. The upload goes through the same sharp pipeline, then the service upload,
  then `find_photos` origin `member_upload`, `uploaded_by` = `current_member_id`.
- [ ] `tests/integration/photos.test.ts`, the storage matrix rows:
  - A visitor with no session hitting `…/storage/v1/object/photos/<path>`, and the `authenticated`
    route with an anon (non-member) token → 400/404, no bytes.
  - A member's `createSignedUrl` works, and the fetch returns bytes.
  - A signed URL with `expiresIn: 1`, fetched after 2 s → error.
  - A revoked member's `createSignedUrl` → error.
  - A member upload of a PNG → stored as WebP. A 5th photo → 409.
- [ ] Green, then commit `feat(photos): private bucket, allowlisted import, member upload`.

### Task 7: App shell, session, join, private page

**Files:** `src/lib/supabase/{server,browser}.ts`, `src/proxy.ts` (or `src/middleware.ts`),
`src/components/{PrivateNotice,JoinForm,BottomNav}.tsx`, `src/app/join/[token]/page.tsx`,
`src/lib/members.ts` + test.

- [ ] Check the convention first: `grep -rl "proxy" node_modules/next/dist/build/*.js | head` and
  read `node_modules/next/dist/docs` if present. Use `proxy.ts` with `export function proxy`
  if Next 16 expects it, else `middleware.ts`. Record which one in the commit message.
- [ ] `server.ts` / `browser.ts`: the standard `@supabase/ssr` `createServerClient` (cookies from
  `next/headers`) and `createBrowserClient`. The proxy refreshes the session on every request,
  except `/api/yotis/*` and static files.
- [ ] `members.ts`: one source for each member's color and initials (`initials(name)` = the first
  2 characters, trimmed). There is a fixed palette of 6 colors, and each member gets
  `palette[hash(id) % 6]`. Test that it is stable for the same id.
- [ ] A `requireMember()` server helper. It reads `current_member_id` and the member row; if there
  is none, it renders `<PrivateNotice/>` ("האתר פרטי. אם קיבלתם קישור הזמנה, פתחו אותו מהטלפון
  שלכם."). It never redirects with data.
- [ ] `JoinForm` (client), a port of the mock's join screen:
  1. Submit → `supabase.auth.signInAnonymously()` (skip it if a session already exists).
  2. `rpc("redeem_invite", {p_token, p_display_name})`.
  3. On success → `router.replace("/")`.
  4. `invite_invalid` → "הקישור הזה כבר לא פעיל. בקשו מיותם קישור חדש." `name_invalid` → "צריך
     שם, עד 30 תווים." Anything else → a sonner error, "משהו לא עבד, נסו שוב".
  5. The button is disabled while the request is in flight.
- [ ] `BottomNav`: the mock's 3 tabs. `ניהול` shows only for the owner.
- [ ] Gate, then commit `feat(app): RTL shell, session proxy, invite join, private notice`.

### Task 8: Board UI (all three view modes, sheet, viewer, realtime)

**Files:** `src/lib/board/{types,load,filters,format}.ts` + tests,
`src/components/board/*`, `src/app/page.tsx`.

- [ ] `types.ts`: the `BoardFind` type (the `finds` columns + `state` + `photos: {url}[]`) and
  `Member`.
- [ ] `load.ts`: `loadBoard(supabase, {archive})` runs the one embedded query from the scale
  review, then `createSignedUrls` for all photo paths in one call, plus `members` and `needs`
  (`Promise.all` for the 3 independent reads). It returns `{finds, members, needs, capped}`.
- [ ] `filters.ts`: a pure `applyView(finds, {tab, chips, q, me, needs})`. `need` = the
  `need_key` is in the open needs (status `נדרש`/`אופציונלי` and `owned<target`). It also exports
  `counts(finds, me)`. Tests:
  - Each tab and each chip filters correctly.
  - The search matches title, city and the condition note.
  - The `need` chip excludes a need marked done.
- [ ] `format.ts`:
  - `freshness(find, members, now)` → "נראתה פעילה לפני 5 שעות · לא אושר מול המוכר" or "אושר
    זמין ע״י נועה · היום 10:20". It uses `Intl.RelativeTimeFormat("he")` and the
    `Asia/Jerusalem` zone.
  - `priceLabel(p)` → "חינם" / "₪1,200" / null.
  - Tests cover each branch, plus midnight in the Israel zone.
- [ ] Components, ported from the mock: same class names, same markup.
  - `Board` (client): it owns `tab/chips/q/mode`. The mode lives in `localStorage("mode")`
    inside try/catch.
  - `BoardBar` (count + the 3-mode switch).
  - `FindCard` / `FindTile` / `FindRow` (one props contract: `{find, me, members, onOpen, onView}`).
  - `ClaimControl` (button, or the "X על זה" / "אצלך" chip). It does
    `rpc("claim_find")`, shows an optimistic pending state on the button only, plays the morph
    animation on success, and on `already_claimed` shows a toast with `"<detail> כבר על זה"`
    and calls refresh.
  - `FindSheet`, which includes:
    - strip, scores, details list
    - destination segment
    - the availability checkbox (disabled unless claimant/owner)
    - status actions: `release_find` / `set_find_status` / `set_destination` /
      `set_availability`, each followed by refresh
    - an upload button when there are <4 photos (POST to `/api/photos/[id]`)
    - drag-to-dismiss
  - `PhotoViewer`: FLIP grow from the tapped thumbnail, snap scroll sideways, swipe down to close,
    Esc, focus returned to the opener, and the dialog is `aria-modal`.
  - **Realtime:** one channel on `finds`, `find_state`, `find_photos` →
    `router.refresh()` **debounced 400 ms**. On unmount → `removeChannel`. If the sheet is open,
    it stays open across the refresh (the open id lives in `Board` state, keyed by `source_id`).
  - **Empty states:** the copy from the mock. Capped → "מוצגות 200 המציאות האחרונות".
  - **Reduced motion:** the mock's media query is ported.
- [ ] `page.tsx`: `requireMember()` → `loadBoard` → `<Board/>`. `export const dynamic = "force-dynamic"`.
  The headers are set to `private, no-store` in `next.config.ts` for every non-API route.
- [ ] Run `humanize-he` over every new string (the board, sheet, toasts, empty states and aria
  labels). Fix the copy before the commit.
- [ ] Gate, then commit `feat(board): photo-first board, 3 view modes, claims, sheet, viewer, realtime`.

### Task 9: Pickup run and owner page

**Files:** `src/app/pickup/page.tsx`, `src/components/PickupList.tsx`, `src/app/owner/page.tsx`,
`src/components/OwnerPanel.tsx`, plus a pure `groupForPickup()` in `src/lib/board/filters.ts` with
a test.

- [ ] `groupForPickup(finds)`: claimed + active finds, grouped by `area` and then by city. The
  groups are ordered by their earliest deadline, then by size. Each group carries `vanCount`. The
  test includes an empty input.
- [ ] Pickup page: a port of the mock. Rows open the same `FindSheet`.
- [ ] Owner page (`is_owner()` must be true, else `PrivateNotice`). It has:
  - Members with their devices (from `devices` + `members`), plus "מכשיר חדש" (`owner_create_invite(member)`)
    and "ביטול גישה" (`owner_revoke_member` / `owner_revoke_device`), each behind an in-page
    confirm step (no `window.confirm`).
  - "הזמנה חדשה" → `owner_create_invite()` → the link is shown once, with a copy button (copy is
    inside a click handler, and a refusal falls back to "סמנו והעתיקו"). The link is never stored
    client-side and never logged.
  - YOTIS health: the newest `ok` event's time, plus the last 20 `rejected`/`ignored_stale`
    events.
  - On each claim row in the sheet: "תיקון" → `owner_set_claim`.
- [ ] Gate, then commit `feat(app): pickup run and owner page`.

### Task 10: Sample data, bootstrap, two-session demo, privacy probe

**Files:** `supabase/seed.sql`, `scripts/e2e-demo.mjs`, `scripts/privacy-probe.mjs`.

- [ ] `seed.sql` (it runs on `db reset` locally only; it is never deployed):
  - 12 sample finds mirroring the mock, with every title prefixed `"דוגמה · "`, plus
    `test_truncate()` for the integration tests.
  - Sample photos: a generated WebP placeholder per find, made by a small script
    (`scripts/make-sample-photos.ts`, sharp) and uploaded to the local bucket. **They are labeled
    sample images, not stock photos.**
- [ ] `e2e-demo.mjs`: Playwright, 2 browser contexts at 360×800.
  1. Bootstrap the owner (Yotam) and make an invite for Noa through the RPC.
  2. Each context opens its link and enters its name.
  3. The board shows a photo `<img>` with `naturalWidth>0`.
  4. Yotam claims a find. Noa's page shows "יותם על זה" within 3 s (realtime).
  5. Noa filters `שלי` (empty) and `פנוי` (the claimed find is gone).
  6. Both click the same unclaimed find at once → exactly one success.
  7. YOTIS end to end:
     - a PUT → it appears in both contexts
     - a PUT with a new price → the same card, the new price, the claim kept
     - `on_board:false` → it disappears
     - `on_board:true` → it is back with the claim
  8. Long titles: a 140-character title renders with no horizontal scroll
     (`scrollWidth===360`).
  9. Screenshots go to the scratchpad. Each step prints PASS/FAIL, and the script exits non-zero
     on any FAIL.
- [ ] `privacy-probe.mjs <base-url>`: the matrix, run against any deployment with only the
  publishable key. It covers no session, an anon user and a random object URL. It prints PASS
  per cell and exits non-zero on any leak.
- [ ] Run both locally and fix until all PASS. Commit `test: sample data, two-session demo, privacy probe`.

### Task 11: Docs, keep-alive cron, handoff

**Files:** `vercel.json`, `src/app/api/health/route.ts`, `docs/setup.md`,
`docs/handoff-yotis.md`, `docs/INVARIANTS.md`, `docs/DECISIONS.md`, `README.md`.

- [ ] `vercel.json`: `{"crons":[{"path":"/api/health","schedule":"17 5 * * *"}]}`. The `health`
  route checks `Authorization: Bearer ${CRON_SECRET}` (Vercel's cron header) and runs one cheap
  read through the admin client (`select 1` via `finds` head count). It returns `{ok:true}` and
  no data.
- [ ] `docs/setup.md`, written as exact owner steps:
  1. Reconnect the Supabase connector with the `rehoot` org.
  2. `supabase link` + `db push` (or the MCP `apply_migration` in order).
  3. Enable anonymous sign-ins on the live project.
  4. Create the Vercel project from `Yotam4/rehoot` (Hobby) and set the env vars.
  5. Run `bootstrap-owner.ts`.
  6. Create one invite per roommate in `/owner`.
  7. Give YOTIS its key.

  It also covers the local dev flow (Docker, the realtime pin, `db:start`, `db reset`, `dev`).
- [ ] `docs/handoff-yotis.md`, short and in Hebrew + English field names:
  - the endpoint and auth
  - the field table (required/optional, limits)
  - what never to send
  - photos (bytes you saw, or an Agora CDN URL)
  - hide/unhide
  - needs from `מלאי וציוד לדירה` (map `מפתח→key`, `פריט→name`, `מצב→status`, `יעד→target`,
    `בבעלות מאומתת→owned`, `קטגוריה→category` via the 6-option map, never `הערות`)
  - how to confirm (GET + `/owner` events)
  - 3 copy-paste example calls
- [ ] `INVARIANTS.md`:
  - I1: one writer per table.
  - I2: `is_active_member()` is the only read gate.
  - I3: the strict schema + PII guard is the only YOTIS input path.
  - I4: no YOTIS body is logged.
  - I5: claims change only via RPC (atomic).
  - I6: the photo bucket is private, and only the service role writes it.

  Each one names its guard test. `DECISIONS.md`: D1–D5 from the spec's decisions table + the
  pepper drop + the realtime pin.
- [ ] Commit `docs: setup, YOTIS handoff, invariants, decisions; daily keep-alive cron`.

### Task 12: Review, reflect, push

- [ ] Run the full gate + `test:int` + `e2e-demo.mjs` + `privacy-probe.mjs` (local) once.
- [ ] `senior-code-review` in rounds until a round finds 0 Critical/High and <3 Medium. Fold the
  remaining Lows into one fix pass.
- [ ] `reflect`: one note in `.reflect/` (rehoot) for this unit.
- [ ] Push `claude/sleepy-darwin-zc4abi`. **No PR unless the owner asks** (session rule). Report
  what is verified locally vs. what waits on the Supabase/Vercel access.

---

## Self-review

- **Spec coverage:** §3.1 tables → T2. §3.2 access → T2/T3/T4. §3.3 API → T5/T6. Photo policy → T6.
  §4 screens → T7/T8/T9. §5 failures → T5/T6/T7/T8 (each listed). §6 scale → the scale review +
  T8 load. §7 proofs 1–8 → T2/T3/T4/T5/T6/T10. §8 demo → T10. §9 setup → T11. §10 handoff → T11.
  §11 later → nothing (correct).
- **Placeholder scan:**
  - The UI component bodies are specified as "port the mock", with the mock file as the code
    source. This is deliberate: the mock is approved, committed, and is the code to copy.
  - Every DB, API and test step carries code or exact cases.
- **Type consistency:**
  - RPC names: `claim_find`, `release_find`, `set_find_status`, `set_destination`,
    `set_availability`, `owner_set_claim`, `owner_create_invite`, `owner_revoke_*`,
    `redeem_invite`, `bootstrap_owner_invite`, `yotis_upsert_find`, `yotis_hide_find`,
    `yotis_replace_needs`. They are used with the same names in T5–T10.
  - `importPhotos`, `findPii`, `isYotis`, `applyView`, `counts` and `groupForPickup` are each
    defined once.
- **Rules:** the snippets avoid physical left/right properties (the mock uses `inset-inline-*`
  and `margin-inline-*`), and the copy avoids gendered slashes.
