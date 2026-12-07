-- Pickup address for a navigate button (owner request 2026-12-07: "if there's an address, let it
-- fill it"). The second exception to "never store an exact address", kept exactly like the
-- seller's phone: in find_contacts only (never in finds, the API reads or the logs), readable by
-- active members, deleted when the find leaves the board, unreadable after 14 days and purged.
-- The board shows a navigate button, not the address text.

alter table public.find_contacts add column address text check (char_length(address) between 3 and 160);
alter table public.find_contacts drop constraint find_contacts_check;
alter table public.find_contacts add constraint find_contacts_any check (phone is not null or wa_message is not null or address is not null);

-- the writer takes the address too; all three replace what was there, all empty deletes the row
drop function public.yotis_set_contact(text, text, text);
create or replace function public.yotis_set_contact(p_source_id text, p_phone text, p_message text, p_address text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.finds where source_id = p_source_id and on_board) then return 'not_found'; end if;
  if p_phone is null and p_message is null and p_address is null then
    delete from public.find_contacts where source_id = p_source_id; return 'ok';
  end if;
  if exists (select 1 from public.find_state where source_id = p_source_id and status <> 'active') then return 'not_active'; end if;
  insert into public.find_contacts (source_id, phone, wa_message, address) values (p_source_id, p_phone, p_message, p_address)
  on conflict (source_id) do update set phone = excluded.phone, wa_message = excluded.wa_message, address = excluded.address,
    set_at = now(), expires_at = now() + interval '14 days';
  return 'ok';
end $$;

revoke execute on function public.yotis_set_contact(text, text, text, text) from public, anon, authenticated;
grant execute on function public.yotis_set_contact(text, text, text, text) to service_role;
