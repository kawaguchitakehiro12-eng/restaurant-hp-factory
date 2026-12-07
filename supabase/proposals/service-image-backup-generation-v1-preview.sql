begin;
create table public.hp_image_backup_generations_v1(
 generation text primary key, site_id text not null, catalog jsonb not null,
 captured_at timestamptz not null default clock_timestamp()
);
alter table public.hp_image_backup_generations_v1 enable row level security;
revoke all on public.hp_image_backup_generations_v1 from public,anon,authenticated;
grant select,insert on public.hp_image_backup_generations_v1 to service_role;

create function public.hp_image_backup_generation_v1(p_actor uuid,p_generation text,p_capture boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare site constant text:='synthetic-hp-customer-qa-20261206';
 snapshot public.hp_image_backup_generations_v1; source jsonb;
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and role='owner' and active)
 then raise sqlstate '42501';end if;
 if p_generation is null or p_generation !~ '^qa-[a-z0-9-]{1,64}$' or p_capture is null
 then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=site for update;
 if not found then raise sqlstate '42501';end if;
 if exists(select 1 from saku_ledger_private.content_retention_tombstones_v1 where site_id=site)
 then return jsonb_build_object('deleted',true);end if;
 select * into snapshot from public.hp_image_backup_generations_v1 where generation=p_generation and site_id=site;
 if not found and p_capture then
  select document into source from public.hp_product_image_catalog where site_id=site;
  if not found or jsonb_typeof(source->'images') is distinct from 'array' or jsonb_array_length(source->'images')>500
  then raise sqlstate '22023';end if;
  insert into public.hp_image_backup_generations_v1(generation,site_id,catalog) values(p_generation,site,source)
  returning * into snapshot;
 end if;
 if snapshot.generation is null then return null;end if;
 return jsonb_build_object('deleted',false,'catalog',snapshot.catalog,'capturedAt',snapshot.captured_at,'checkedThrough',clock_timestamp());
end;$$;
revoke all on function public.hp_image_backup_generation_v1(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.hp_image_backup_generation_v1(uuid,text,boolean) to service_role;
commit;
