-- Seller contact for one-tap WhatsApp / call (owner decision 2026-12-07, reverses the old
-- "never store a seller phone" rule for this ONE table): YOTIS may attach the seller's number and
-- a ready WhatsApp draft to a find. All active members can read it. The board never sends
-- anything: the buttons open the member's own WhatsApp / dialer with the draft typed in.
-- Kept apart from `finds` so no other read (GET /finds, the API, the logs) ever carries it.
-- Retention: deleted when the find leaves the board (hidden, collected, not relevant), and
-- unreadable after 14 days (RLS) and purged by the daily cron.

create table public.find_contacts (
  source_id text primary key references public.finds (source_id) on delete cascade,
  phone text check (phone ~ '^\+972(5\d|7\d|[2-489])\d{7}$'),
  wa_message text check (char_length(wa_message) between 1 and 600),
  -- either may be missing (YOTIS found no number, or wrote no draft), not both
  set_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  check (phone is not null or wa_message is not null)
);
create index if not exists find_contacts_expires_idx on public.find_contacts (expires_at);

alter table public.find_contacts enable row level security;
revoke all on public.find_contacts from anon, authenticated;
grant select on public.find_contacts to authenticated;
create policy contacts_read on public.find_contacts for select to authenticated
  using ((select public.is_active_member()) and expires_at > now());

create trigger find_contacts_pulse after insert or update or delete on public.find_contacts
  for each statement execute function public._bump_board_pulse();

-- YOTIS's writer. 'ok' | 'not_found' (unknown or hidden find) | 'not_active' (archived).
create or replace function public.yotis_set_contact(p_source_id text, p_phone text, p_message text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.finds where source_id = p_source_id and on_board) then return 'not_found'; end if;
  if p_phone is null and p_message is null then
    delete from public.find_contacts where source_id = p_source_id; return 'ok';
  end if;
  if exists (select 1 from public.find_state where source_id = p_source_id and status <> 'active') then return 'not_active'; end if;
  insert into public.find_contacts (source_id, phone, wa_message) values (p_source_id, p_phone, p_message)
  on conflict (source_id) do update set phone = excluded.phone, wa_message = excluded.wa_message,
    set_at = now(), expires_at = now() + interval '14 days';
  return 'ok';
end $$;

create or replace function public.yotis_clear_contact(p_source_id text) returns void
language sql security definer set search_path = '' as $$
  delete from public.find_contacts where source_id = p_source_id;
$$;

-- The daily cron (/api/health) calls this: expired rows are already unreadable; this removes them.
create or replace function public.purge_expired_contacts() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.find_contacts where expires_at <= now();
  get diagnostics n = row_count; return n;
end $$;

-- Leaving the board deletes the number, whoever caused it.
create or replace function public._drop_contact_on_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.find_contacts where source_id = new.source_id;
  return null;
end $$;
create trigger finds_drop_contact after update of on_board on public.finds
  for each row when (new.on_board = false) execute function public._drop_contact_on_leave();
create trigger find_state_drop_contact after insert or update of status on public.find_state
  for each row when (new.status <> 'active') execute function public._drop_contact_on_leave();

revoke execute on function public.yotis_set_contact(text, text, text), public.yotis_clear_contact(text),
  public.purge_expired_contacts(), public._drop_contact_on_leave() from public, anon, authenticated;
grant execute on function public.yotis_set_contact(text, text, text), public.yotis_clear_contact(text),
  public.purge_expired_contacts() to service_role;
