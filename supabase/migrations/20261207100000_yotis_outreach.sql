-- YOTIS records that it messaged a seller on the owner's behalf (owner request 2026-12-07).
-- YOTIS becomes a member row (is_agent) with no devices, so it can never sign in: it acts only
-- through the service-role RPC below. Recording a contact also claims the find for YOTIS when
-- nobody holds it, so the board shows it as "YOTIS על זה" like any roommate.
-- No message text, seller name, phone or chat link is stored: only channel + time.

alter table public.members add column if not exists is_agent boolean not null default false;
create unique index if not exists members_one_agent on public.members (is_agent) where is_agent;

create table public.find_outreach (
  id bigint generated always as identity primary key,
  source_id text not null references public.finds (source_id) on delete cascade,
  member_id uuid not null references public.members (id),
  channel text not null check (channel in ('whatsapp', 'agora', 'yad2', 'facebook', 'other')),
  sent_at timestamptz not null,
  idempotency_key text not null unique check (idempotency_key ~ '^[A-Za-z0-9._:-]{8,80}$'),
  created_at timestamptz not null default now()
);
create index if not exists find_outreach_source_idx on public.find_outreach (source_id, sent_at desc);

alter table public.find_outreach enable row level security;
revoke all on public.find_outreach from anon, authenticated;
grant select on public.find_outreach to authenticated;
create policy outreach_read on public.find_outreach for select to authenticated using ((select public.is_active_member()));

create trigger find_outreach_pulse after insert or update or delete on public.find_outreach
  for each statement execute function public._bump_board_pulse();

-- YOTIS never gets a device (a sign-in): an invite for its row fails here, whatever the UI does.
create or replace function public._no_agent_device() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.members where id = new.member_id and is_agent) then
    raise exception 'agent_cannot_sign_in' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public._no_agent_device() from public, anon, authenticated;
create trigger devices_no_agent before insert or update of member_id on public.devices
  for each row execute function public._no_agent_device();
create trigger invites_no_agent before insert or update of member_id on public.invites
  for each row execute function public._no_agent_device();

-- YOTIS's member id, created on first use. A revoked YOTIS stays revoked (the owner's off switch).
create or replace function public._yotis_member() returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_revoked timestamptz;
begin
  insert into public.members (display_name, is_agent) values ('YOTIS', true) on conflict (is_agent) where is_agent do nothing;
  select id, revoked_at into v_id, v_revoked from public.members where is_agent;
  if v_revoked is not null then raise exception 'yotis_revoked' using errcode = '42501'; end if;
  return v_id;
end $$;

-- outcome: 'ok' | 'duplicate' (same idempotency key, nothing changed) | 'not_found'
-- claim:   'yotis' (YOTIS holds it) | 'member' (a roommate holds it; kept) | 'not_active' (archived) | 'free'
--          ('free' only on a duplicate, when someone released it since)
create or replace function public.yotis_record_outreach(p_source_id text, p_channel text, p_sent_at timestamptz, p_key text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid; v_prev text; v_holder uuid; v_status public.find_status;
begin
  -- a hidden find (on_board = false) is not_found, like the board
  if not exists (select 1 from public.finds where source_id = p_source_id and on_board) then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  v_me := public._yotis_member();
  -- on conflict waits for a concurrent send of the same key, so one key is one row, race-free
  insert into public.find_outreach (source_id, member_id, channel, sent_at, idempotency_key)
  values (p_source_id, v_me, p_channel, p_sent_at, p_key)
  on conflict (idempotency_key) do nothing;
  if not found then
    select source_id into v_prev from public.find_outreach where idempotency_key = p_key;
    if v_prev <> p_source_id then raise exception 'key_reused' using errcode = '22023'; end if;
    select claimed_by, status into v_holder, v_status from public.find_state where source_id = p_source_id;
    return jsonb_build_object('outcome', 'duplicate', 'claim',
      case when v_holder = v_me then 'yotis' when v_holder is not null then 'member' when v_status = 'active' then 'free' else 'not_active' end);
  end if;
  perform public._ensure_state(p_source_id);
  update public.find_state set claimed_by = v_me, claimed_at = now(), updated_at = now(), updated_by = v_me
   where source_id = p_source_id and claimed_by is null and status = 'active';
  select claimed_by, status into v_holder, v_status from public.find_state where source_id = p_source_id;
  return jsonb_build_object('outcome', 'ok', 'claim',
    case when v_holder = v_me then 'yotis' when v_holder is not null then 'member' when v_status = 'active' then 'free' else 'not_active' end);
end $$;

-- YOTIS has no device, so current_member_id() is never YOTIS; the roommate RPCs need no change.
revoke execute on function public._yotis_member(), public.yotis_record_outreach(text, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.yotis_record_outreach(text, text, timestamptz, text) to service_role;
