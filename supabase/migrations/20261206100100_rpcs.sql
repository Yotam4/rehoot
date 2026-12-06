-- Invites, devices, claims, statuses. Every write a roommate makes goes through these.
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
  -- a former roommate's open claims go back on the board (archived history keeps its name)
  update public.find_state set claimed_by = null, claimed_at = null, destination = null, destination_member = null,
    availability_confirmed_at = null, confirmed_by = null, updated_at = now(), updated_by = public.current_member_id()
   where claimed_by = p_member and status = 'active';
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
-- Supabase's default privileges grant EXECUTE on new functions to authenticated too: revoke it, or
-- any anonymous sign-in could mint the first owner invite (review R1 H1).
revoke execute on function public.bootstrap_owner_invite() from authenticated;
grant execute on function public.bootstrap_owner_invite() to service_role;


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
  if p_member is not null and not exists (select 1 from public.members where id = p_member and revoked_at is null) then
    raise exception 'member_invalid' using errcode = '22023'; end if;
  perform public._ensure_state(p_source_id);
  -- a moved or cleared claim starts clean: the old claimant's destination and confirmation don't carry over
  update public.find_state set claimed_by = p_member, claimed_at = case when p_member is null then null else now() end,
    destination = null, destination_member = null, availability_confirmed_at = null, confirmed_by = null,
    status = 'active', updated_at = now(), updated_by = public.current_member_id() where source_id = p_source_id;
end $$;

revoke execute on function public._ensure_state(text), public._can_edit(text) from public, anon, authenticated;
revoke execute on function public.claim_find(text), public.release_find(text),
  public.set_find_status(text, public.find_status), public.set_destination(text, public.find_destination),
  public.set_availability(text, boolean), public.owner_set_claim(text, uuid) from public, anon;
grant execute on function public.claim_find(text), public.release_find(text),
  public.set_find_status(text, public.find_status), public.set_destination(text, public.find_destination),
  public.set_availability(text, boolean), public.owner_set_claim(text, uuid) to authenticated;
