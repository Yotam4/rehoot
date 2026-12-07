-- Name login + one permanent shared link (owner request 2026-12-07: "each username held by name",
-- "links stay indefinitely, work for as many users as I want").
-- Opening the shared link and typing a name signs this browser in as the member with that name
-- (any device, any number of times); a new name becomes a new roommate. The owner's name also
-- needs the owner PIN, so a leaked link can impersonate a roommate but never take over the board.
-- The link is permanent until the owner makes a new one (the old one stops working at once).

-- the shared link: plain token (the owner must be able to copy it again), never readable by clients
create table public.shared_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (token ~ '^[0-9a-f]{48}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index if not exists shared_links_one_live on public.shared_links ((true)) where revoked_at is null;
alter table public.shared_links enable row level security;
revoke all on public.shared_links from anon, authenticated;

-- the owner PIN (bcrypt) + a lockout after repeated misses; no client access
create table public.owner_pins (
  member_id uuid primary key references public.members (id) on delete cascade,
  pin_hash text not null,
  failed integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.owner_pins enable row level security;
revoke all on public.owner_pins from anon, authenticated;

-- one active person per name (case-insensitive); YOTIS is not a person here
create unique index if not exists members_name_active on public.members (lower(display_name)) where revoked_at is null and not is_agent;

create or replace function public._norm_name(p text) returns text
language sql immutable set search_path = '' as $$ select regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g') $$;

-- Sign in with a link. Returns {status, new?}: new = this name was not on the board yet. status: 'ok' | 'pin_required' | 'pin_wrong' | 'pin_locked' | 'pin_not_set'.
-- (PIN outcomes are returned, not raised, so a miss is counted and not rolled back.)
-- Raises invite_invalid, name_invalid, name_taken, board_full.
create or replace function public.join_board(p_token text, p_name text, p_pin text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := public._norm_name(p_name);
  v_member public.members;
  v_pin public.owner_pins;
  v_new boolean := false;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.shared_links where token = p_token and revoked_at is null) then
    -- not the shared link: a single-use invite (a device link, or the first owner link)
    if lower(v_name) = 'yotis' then raise exception 'name_taken' using errcode = '22023'; end if;
    begin
      perform public.redeem_invite(p_token, v_name);
    exception when unique_violation then
      raise exception 'name_taken' using errcode = '22023';
    end;
    return jsonb_build_object('status', 'ok');
  end if;
  if char_length(v_name) not between 1 and 30 then raise exception 'name_invalid' using errcode = '22023'; end if;
  -- the agent's name is not a person anyone can become
  if lower(v_name) = 'yotis' then raise exception 'name_taken' using errcode = '22023'; end if;

  select * into v_member from public.members where revoked_at is null and not is_agent and lower(display_name) = lower(v_name);
  if found and v_member.is_owner then
    select * into v_pin from public.owner_pins where member_id = v_member.id for update;
    if not found then return jsonb_build_object('status', 'pin_not_set'); end if;
    if v_pin.locked_until > now() then return jsonb_build_object('status', 'pin_locked'); end if;
    if p_pin is null or p_pin = '' then return jsonb_build_object('status', 'pin_required'); end if;
    if v_pin.pin_hash <> extensions.crypt(p_pin, v_pin.pin_hash) then
      -- 5 misses in a row lock the owner name for 15 minutes
      update public.owner_pins set failed = case when failed + 1 >= 5 then 0 else failed + 1 end,
        locked_until = case when failed + 1 >= 5 then now() + interval '15 minutes' else locked_until end
       where member_id = v_member.id;
      return jsonb_build_object('status', 'pin_wrong');
    end if;
    update public.owner_pins set failed = 0, locked_until = null where member_id = v_member.id;
  elsif not found then
    if (select count(*) from public.members where revoked_at is null and not is_agent) >= 8 then
      raise exception 'board_full' using errcode = 'P0001';
    end if;
    begin
      insert into public.members (display_name) values (v_name) returning * into v_member;
      v_new := true;
    exception when unique_violation then
      -- the same new name joined at the same moment on another phone: it is that person
      select * into v_member from public.members where revoked_at is null and not is_agent and lower(display_name) = lower(v_name);
      if v_member.is_owner then return jsonb_build_object('status', 'pin_required'); end if;
    end;
  end if;

  insert into public.devices (auth_user_id, member_id) values (v_uid, v_member.id)
  on conflict (auth_user_id) do update set member_id = excluded.member_id, revoked_at = null, last_seen_at = now();
  return jsonb_build_object('status', 'ok', 'new', v_new);
end $$;

-- The owner's link: the live one, made on first ask. p_new = true replaces it (the old one dies).
create or replace function public.owner_shared_link(p_new boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_new then update public.shared_links set revoked_at = now() where revoked_at is null; end if;
  select token into v_token from public.shared_links where revoked_at is null;
  if v_token is null then
    v_token := encode(extensions.gen_random_bytes(24), 'hex');
    insert into public.shared_links (token) values (v_token);
  end if;
  return v_token;
end $$;

create or replace function public.owner_set_pin(p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_member_id();
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_pin !~ '^\d{4,8}$' then raise exception 'pin_invalid' using errcode = '22023'; end if;
  insert into public.owner_pins (member_id, pin_hash) values (v_me, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (member_id) do update set pin_hash = excluded.pin_hash, failed = 0, locked_until = null, updated_at = now();
end $$;

create or replace function public.owner_has_pin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_owner() and exists (select 1 from public.owner_pins where member_id = public.current_member_id());
$$;

revoke execute on function public.join_board(text, text, text), public.owner_shared_link(boolean), public.owner_set_pin(text),
  public.owner_has_pin(), public._norm_name(text) from public, anon;
grant execute on function public.join_board(text, text, text), public.owner_shared_link(boolean), public.owner_set_pin(text),
  public.owner_has_pin() to authenticated;
