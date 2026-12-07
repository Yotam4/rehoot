-- The ✕ on an item (owner request 2026-12-07): "remove for yourself or for everyone".
-- For me: a private hide (find_hides) that only this member reads and writes, on all their
--   devices; the item moves to their archive, from where they can bring it back.
-- For everyone: the shared "not relevant" status (everyone's archive; the owner can restore it).
--   Anyone may do it to a free item; a held item only by its holder or the owner.

create table public.find_hides (
  member_id uuid not null references public.members (id) on delete cascade,
  source_id text not null references public.finds (source_id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (member_id, source_id)
);
create index if not exists find_hides_source_idx on public.find_hides (source_id);

alter table public.find_hides enable row level security;
revoke all on public.find_hides from anon, authenticated;
grant select on public.find_hides to authenticated;
-- only your own hides: nobody sees what another roommate hid
create policy hides_read_own on public.find_hides for select to authenticated
  using ((select public.is_active_member()) and member_id = (select public.current_member_id()));

create trigger find_hides_pulse after insert or update or delete on public.find_hides
  for each statement execute function public._bump_board_pulse();

create or replace function public.hide_find_for_me(p_source_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_member_id();
begin
  if v_me is null then raise exception 'not_member' using errcode = '42501'; end if;
  if not exists (select 1 from public.finds where source_id = p_source_id and on_board) then
    raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.find_hides (member_id, source_id) values (v_me, p_source_id) on conflict do nothing;
end $$;

create or replace function public.unhide_find_for_me(p_source_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_member_id();
begin
  if v_me is null then raise exception 'not_member' using errcode = '42501'; end if;
  delete from public.find_hides where member_id = v_me and source_id = p_source_id;
end $$;

-- Remove for everyone: "not relevant". Raises held_by_other (detail = the holder's name).
create or replace function public.dismiss_find(p_source_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_member_id(); v_holder uuid; v_name text;
begin
  if v_me is null then raise exception 'not_member' using errcode = '42501'; end if;
  perform public._ensure_state(p_source_id);
  select claimed_by into v_holder from public.find_state where source_id = p_source_id for update;
  if v_holder is not null and v_holder <> v_me and not public.is_owner() then
    select display_name into v_name from public.members where id = v_holder;
    raise exception 'held_by_other' using errcode = '42501', detail = coalesce(v_name, '');
  end if;
  update public.find_state set status = 'not_relevant', updated_at = now(), updated_by = v_me
   where source_id = p_source_id and status = 'active';
  if not found then raise exception 'not_active' using errcode = 'P0001'; end if;
end $$;

revoke execute on function public.hide_find_for_me(text), public.unhide_find_for_me(text), public.dismiss_find(text) from public, anon;
grant execute on function public.hide_find_for_me(text), public.unhide_find_for_me(text), public.dismiss_find(text) to authenticated;
