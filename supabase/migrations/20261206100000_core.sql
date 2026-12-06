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
  yotis_at timestamptz, -- yotis rows: the yotis_updated_at of the PUT that brought this photo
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
create policy state_read on public.find_state for select to authenticated using ((select public.is_active_member())
  and exists (select 1 from public.finds f where f.source_id = find_state.source_id and f.on_board));
create policy needs_read on public.needs for select to authenticated using ((select public.is_active_member()));
create policy devices_owner on public.devices for select to authenticated using ((select public.is_owner()));
create policy invites_owner on public.invites for select to authenticated using ((select public.is_owner()));
create policy events_owner on public.yotis_events for select to authenticated using ((select public.is_owner()));

revoke execute on function public.current_member_id(), public.is_active_member(), public.is_owner() from public, anon;
grant execute on function public.current_member_id(), public.is_active_member(), public.is_owner() to authenticated;
