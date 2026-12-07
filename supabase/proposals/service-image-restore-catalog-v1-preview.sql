-- Depends on service-content-retention-facts-v1-preview.sql.
begin;
create table public.hp_image_restore_pages_v1(
 generation text not null, page_offset int not null, entries jsonb not null,
 primary key(generation,page_offset)
);
create table public.hp_image_restored_catalogs_v1(
 generation text primary key, site_id text not null, catalog jsonb not null,
 restored_at timestamptz not null default clock_timestamp()
);
alter table public.hp_image_restore_pages_v1 enable row level security;
alter table public.hp_image_restored_catalogs_v1 enable row level security;
revoke all on public.hp_image_restore_pages_v1,public.hp_image_restored_catalogs_v1 from public,anon,authenticated;
grant select,insert on public.hp_image_restore_pages_v1,public.hp_image_restored_catalogs_v1 to service_role;
create function public.hp_image_restore_stage_v1(p_actor uuid,p_site text,p_generation text,p_action text,p_offset int,p_entries jsonb,p_catalog jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare recorded jsonb;retained jsonb;entry_limit int;
begin
 if p_site is distinct from 'synthetic-hp-customer-qa-20261206' or
    not exists(select 1 from public.service_staff where user_id=p_actor and role='owner' and active) then raise sqlstate '42501';end if;
 if p_generation is null or p_generation !~ '^qa-[a-z0-9-]{1,64}$' or p_action is null or
    p_action not in ('stage','finish') or jsonb_typeof(p_entries) is distinct from 'array' then raise sqlstate '22023';end if;
 entry_limit:=case when p_action='stage' then 16 else 1500 end;
 if jsonb_array_length(p_entries)>entry_limit or exists(
  select 1 from jsonb_array_elements(p_entries) e
  where e->>'hpId' is distinct from p_site or e->>'kind' is distinct from 'image'
  or coalesce(e->>'sha256','') !~ '^[a-f0-9]{64}$'
  or coalesce(e->>'key','') !~ ('^generations/'||p_generation||'/sites/'||p_site||'/[a-z0-9-]{36}\.webp$')
 ) then raise sqlstate '22023';end if;
 -- Same parent-row lock as the retention write path.
 perform 1 from public.demo_sites where id=p_site for update;
 if not found then raise sqlstate '42501';end if;
 if exists(select 1 from saku_ledger_private.content_retention_tombstones_v1 where site_id=p_site) then raise sqlstate 'PT409';end if;
 if p_action='stage' then
  if p_offset is null or p_offset<0 or p_offset>=1500 or p_offset%16<>0 or
     jsonb_array_length(p_entries) not between 1 and 16 or p_catalog is not null then raise sqlstate '22023';end if;
  select entries into recorded from public.hp_image_restore_pages_v1 where generation=p_generation and page_offset=p_offset;
  if found then return recorded=p_entries;end if;
  if exists(select 1 from public.hp_image_restored_catalogs_v1 where generation=p_generation) then return false;end if;
  insert into public.hp_image_restore_pages_v1 values(p_generation,p_offset,p_entries);
  return true;
 end if;
 if p_offset is not null or jsonb_typeof(p_catalog->'images') is distinct from 'array' or
    jsonb_array_length(p_catalog->'images')>500 or jsonb_array_length(p_catalog->'images')*3<>jsonb_array_length(p_entries) then raise sqlstate '22023';end if;
 if exists(select 1 from jsonb_array_elements(p_catalog->'images') i
  where i->>'state' is distinct from 'ready' or jsonb_typeof(i->'variants') is distinct from 'array'
  or case when jsonb_typeof(i->'variants')='array' then jsonb_array_length(i->'variants')<>3 else true end
 ) then raise sqlstate '22023';end if;
 select coalesce(jsonb_agg(jsonb_build_object('hpId',p_site,'kind','image',
   'key','generations/'||p_generation||'/'||(v.value->>'key'),'sha256',v.value->>'hash')
   order by i.ordinality,v.ordinality),'[]'::jsonb) into retained
 from jsonb_array_elements(p_catalog->'images') with ordinality i
 cross join lateral jsonb_array_elements(i.value->'variants') with ordinality v;
 if retained<>p_entries then return false;end if;
 select coalesce(jsonb_agg(e.value order by r.page_offset,e.ordinality),'[]'::jsonb) into recorded
 from public.hp_image_restore_pages_v1 r cross join lateral jsonb_array_elements(r.entries) with ordinality e
 where r.generation=p_generation;
 if recorded<>p_entries or
  (select count(distinct e->>'key') from jsonb_array_elements(recorded) e)<>jsonb_array_length(recorded) or exists(
   select 1 from (
    select page_offset,coalesce(sum(jsonb_array_length(entries)) over(order by page_offset rows between unbounded preceding and 1 preceding),0) as expected_offset
    from public.hp_image_restore_pages_v1 where generation=p_generation
   ) pages where page_offset<>expected_offset
  ) then return false;end if;
 select catalog into retained from public.hp_image_restored_catalogs_v1 where generation=p_generation;
 if found then return retained=p_catalog;end if;
 insert into public.hp_image_restored_catalogs_v1(generation,site_id,catalog) values(p_generation,p_site,p_catalog);
 return true;
end;$$;
revoke all on function public.hp_image_restore_stage_v1(uuid,text,text,text,int,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.hp_image_restore_stage_v1(uuid,text,text,text,int,jsonb,jsonb) to service_role;
commit;
