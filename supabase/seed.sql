-- LOCAL ONLY (supabase db reset). Never a migration: the hosted project never gets these.

-- Test helper: integration tests wipe app tables between files.
create or replace function public.test_truncate() returns void
language sql security definer set search_path = '' as $$
  truncate public.yotis_events, public.find_photos, public.find_state, public.finds, public.needs,
    public.invites, public.devices, public.shared_links, public.find_hides, public.members restart identity cascade;
  delete from auth.users where true;
$$;
revoke execute on function public.test_truncate() from public, anon, authenticated;
grant execute on function public.test_truncate() to service_role;
