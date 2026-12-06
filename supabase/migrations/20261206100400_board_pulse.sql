-- Realtime for the board, RLS-safe.
-- Problem: when YOTIS hides a find, the updated row fails the member's RLS check, so Supabase
-- Realtime never delivers that change and the card stays on screen. Fix: one row that every
-- member can read, bumped once per writing STATEMENT on finds / find_state / find_photos.
-- Clients listen to this row only and refetch. It carries no find data, and a bulk write is
-- one event, not N.
create table public.board_pulse (
  id smallint primary key default 1 check (id = 1),
  at timestamptz not null default now()
);
insert into public.board_pulse (id) values (1) on conflict do nothing;

alter table public.board_pulse enable row level security;
revoke all on public.board_pulse from anon, authenticated;
grant select on public.board_pulse to authenticated;
create policy pulse_read on public.board_pulse for select to authenticated using ((select public.is_active_member()));

create or replace function public._bump_board_pulse() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.board_pulse set at = clock_timestamp() where id = 1;
  return null;
end $$;
revoke execute on function public._bump_board_pulse() from public, anon, authenticated;

create trigger finds_pulse after insert or update or delete on public.finds for each statement execute function public._bump_board_pulse();
create trigger find_state_pulse after insert or update or delete on public.find_state for each statement execute function public._bump_board_pulse();
create trigger find_photos_pulse after insert or update or delete on public.find_photos for each statement execute function public._bump_board_pulse();

alter publication supabase_realtime drop table public.finds, public.find_state, public.find_photos;
alter publication supabase_realtime add table public.board_pulse;
