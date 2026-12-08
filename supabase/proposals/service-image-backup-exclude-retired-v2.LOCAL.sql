-- Apply after service-image-backup-generation-v1 and the retirement ledger.
-- Preserve existing generations and only filter new captures.
begin;
create or replace function public.hp_image_backup_generation_v1(p_actor uuid,p_generation text,p_capture boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare site constant text:='synthetic-hp-customer-qa-20261206';
 snapshot public.hp_image_backup_generations_v1; source jsonb; kept_images jsonb;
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
  select coalesce(jsonb_agg(i.value order by i.ordinality),'[]'::jsonb) into kept_images
  from jsonb_array_elements(source->'images') with ordinality i
  where not exists(
   select 1 from public.hp_image_retirement_requests_v1 r
   where r.site_id=site and r.image_id::text=i.value->>'id'
  );
  insert into public.hp_image_backup_generations_v1(generation,site_id,catalog)
  values(p_generation,site,jsonb_set(source,'{images}',kept_images)) returning * into snapshot;
 end if;
 if snapshot.generation is null then return null;end if;
 return jsonb_build_object('deleted',false,'catalog',snapshot.catalog,'capturedAt',snapshot.captured_at,'checkedThrough',clock_timestamp());
end;$$;
commit;
