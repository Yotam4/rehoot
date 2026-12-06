-- Private photo bucket + the two photo writers + realtime.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/webp'];

-- No storage policy for members at all: the server signs URLs with the service role, and only for
-- the photo rows the member's own RLS read of find_photos returned (on-board finds). One read gate,
-- so a hidden find's photos can't be listed or signed (review R1 H2).

-- YOTIS replaces its own photos. Member uploads are kept and keep their slots; YOTIS fills
-- what is left (max 4). Returns the storage paths no longer referenced (the caller deletes them).
-- The photo clock: the yotis_updated_at of the PUT that last SET a find's photos — including a PUT
-- that cleared them (photos: []). Written only by photos_replace_yotis; nobody else reads it (RLS on,
-- no policy, no grant). Not finds.yotis_updated_at, which a photo-less PUT or a hide also moves
-- (review R2 M2), and not the photo rows, which a clearing PUT leaves none of (review R3 M2).
create table public.yotis_photo_sets (
  source_id text primary key references public.finds (source_id) on delete cascade,
  at timestamptz not null
);
alter table public.yotis_photo_sets enable row level security;
revoke all on public.yotis_photo_sets from anon, authenticated;

-- p_at is the yotis_updated_at of the PUT that sent these photos. If a newer PUT already set the
-- photos, this one finished late: nothing changes and it returns NULL ("superseded").
create or replace function public.photos_replace_yotis(p_source_id text, p_paths text[], p_at timestamptz) returns text[]
language plpgsql security definer set search_path = '' as $$
declare v_old text[]; v_member public.find_photos[]; v_room int; v_keep text[]; v_drop text[]; i int := 0; r public.find_photos; p text;
begin
  perform 1 from public.finds where source_id = p_source_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.yotis_photo_sets where source_id = p_source_id and at > p_at) then
    return null;
  end if;
  insert into public.yotis_photo_sets (source_id, at) values (p_source_id, p_at)
  on conflict (source_id) do update set at = excluded.at;
  select coalesce(array_agg(storage_path), '{}') into v_old from public.find_photos where source_id = p_source_id and origin = 'yotis';
  select coalesce(array_agg(fp order by position), '{}') into v_member from public.find_photos fp where source_id = p_source_id and origin = 'member_upload';
  v_room := greatest(0, 4 - coalesce(array_length(v_member, 1), 0));
  v_keep := coalesce(p_paths[1:v_room], '{}');
  delete from public.find_photos where source_id = p_source_id;
  foreach p in array v_keep loop
    insert into public.find_photos (source_id, position, storage_path, origin) values (p_source_id, i, p, 'yotis'); i := i + 1;
  end loop;
  foreach r in array v_member loop
    insert into public.find_photos (source_id, position, storage_path, origin, uploaded_by, created_at)
    values (p_source_id, i, r.storage_path, 'member_upload', r.uploaded_by, r.created_at); i := i + 1;
  end loop;
  select coalesce(array_agg(x), '{}') into v_drop from unnest(v_old || p_paths) x where not (x = any (v_keep));
  return v_drop;
end $$;

-- A roommate's upload (called by the server route after it checked the session).
create or replace function public.photos_add_member(p_source_id text, p_path text, p_member uuid) returns smallint
language plpgsql security definer set search_path = '' as $$
declare v_pos smallint;
begin
  perform 1 from public.finds where source_id = p_source_id and on_board for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select count(*) into v_pos from public.find_photos where source_id = p_source_id;
  if v_pos >= 4 then raise exception 'photos_full' using errcode = 'P0001'; end if;
  insert into public.find_photos (source_id, position, storage_path, origin, uploaded_by) values (p_source_id, v_pos, p_path, 'member_upload', p_member);
  return v_pos;
end $$;

revoke execute on function public.photos_replace_yotis(text, text[], timestamptz), public.photos_add_member(text, text, uuid) from public, anon, authenticated;
grant execute on function public.photos_replace_yotis(text, text[], timestamptz), public.photos_add_member(text, text, uuid) to service_role;

alter publication supabase_realtime add table public.finds, public.find_state, public.find_photos;
