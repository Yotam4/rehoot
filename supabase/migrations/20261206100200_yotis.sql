-- YOTIS's writers (service role only). One writer per table: finds and needs are written here.
create or replace function public.yotis_upsert_find(p jsonb) returns text   -- 'ok' | 'ignored_stale'
language plpgsql security definer set search_path = '' as $$
declare r public.finds; v_hit text;
begin
  r := jsonb_populate_record(null::public.finds, p);
  insert into public.finds as f (source_id,title,price_ils,city,area,category,dimensions,condition_note,to_check,pickup_note,
    car_fit,floor,elevator,needs_disassembly,condition_score,condition_reason,worth_score,worth_reason,est_new_price_ils,
    brand_model,age_years,standout,need_key,listing_url,source_site,listed_at,last_seen_live_at,pickup_deadline,on_board,yotis_updated_at)
  values (r.source_id,r.title,r.price_ils,r.city,coalesce(r.area,'other'),r.category,r.dimensions,r.condition_note,r.to_check,r.pickup_note,
    r.car_fit,r.floor,r.elevator,r.needs_disassembly,r.condition_score,r.condition_reason,r.worth_score,r.worth_reason,r.est_new_price_ils,
    r.brand_model,r.age_years,coalesce(r.standout,false),r.need_key,r.listing_url,r.source_site,r.listed_at,r.last_seen_live_at,r.pickup_deadline,
    coalesce(r.on_board,true),r.yotis_updated_at)
  on conflict (source_id) do update set
    title=excluded.title, price_ils=excluded.price_ils, city=excluded.city, area=excluded.area, category=excluded.category,
    dimensions=excluded.dimensions, condition_note=excluded.condition_note, to_check=excluded.to_check, pickup_note=excluded.pickup_note,
    car_fit=excluded.car_fit, floor=excluded.floor, elevator=excluded.elevator, needs_disassembly=excluded.needs_disassembly,
    condition_score=excluded.condition_score, condition_reason=excluded.condition_reason, worth_score=excluded.worth_score,
    worth_reason=excluded.worth_reason, est_new_price_ils=excluded.est_new_price_ils, brand_model=excluded.brand_model,
    age_years=excluded.age_years, standout=excluded.standout, need_key=excluded.need_key, listing_url=excluded.listing_url,
    source_site=excluded.source_site, listed_at=excluded.listed_at, last_seen_live_at=excluded.last_seen_live_at,
    pickup_deadline=excluded.pickup_deadline, on_board=excluded.on_board, yotis_updated_at=excluded.yotis_updated_at, updated_at=now()
  where f.yotis_updated_at < excluded.yotis_updated_at
  returning 'ok' into v_hit;
  return coalesce(v_hit, 'ignored_stale');
end $$;

create or replace function public.yotis_hide_find(p_source_id text, p_at timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.finds set on_board = false, yotis_updated_at = p_at, updated_at = now()
   where source_id = p_source_id and yotis_updated_at < p_at;
  if found then return 'ok'; end if;
  if not exists (select 1 from public.finds where source_id = p_source_id) then return 'not_found'; end if;
  return 'ignored_stale';
end $$;

create or replace function public.yotis_replace_needs(p jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.needs where true;
  insert into public.needs (key,name,category,status,target,owned)
  select x.key, x.name, x.category, x.status, coalesce(x.target,1), coalesce(x.owned,0)
  from jsonb_populate_recordset(null::public.needs, p) x;
  get diagnostics n = row_count; return n;
end $$;

create or replace function public._cap_yotis_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.yotis_events where id < (select min(id) from (select id from public.yotis_events order by id desc limit 200) k);
  return null;
end $$;
revoke execute on function public._cap_yotis_events() from public, anon, authenticated;
create trigger yotis_events_cap after insert on public.yotis_events for each statement execute function public._cap_yotis_events();

revoke execute on function public.yotis_upsert_find(jsonb), public.yotis_hide_find(text,timestamptz), public.yotis_replace_needs(jsonb)
  from public, anon, authenticated;
grant execute on function public.yotis_upsert_find(jsonb), public.yotis_hide_find(text,timestamptz), public.yotis_replace_needs(jsonb) to service_role;
