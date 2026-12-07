-- Local/isolated Preview proposal. No physical object deletion.
begin;
create table public.hp_image_retirement_requests_v1(
 site_id text not null references public.demo_sites(id),
 image_id uuid not null,
 actor_id uuid not null,
 requested_at timestamptz not null default clock_timestamp(),
 variant_ids text[] not null check (cardinality(variant_ids)=3),
 primary key(site_id,image_id)
);
alter table public.hp_image_retirement_requests_v1 enable row level security;
revoke all on public.hp_image_retirement_requests_v1 from public,anon,authenticated;
grant select,insert on public.hp_image_retirement_requests_v1 to service_role;

create function saku_ledger_private.hp_editor_media_refs_v1(p_content jsonb,p_site text)
returns setof text language sql immutable security invoker set search_path='' as $$
 select parts[2]
 from jsonb_path_query(p_content,'$.** ? (@.type() == "string")') v
 cross join lateral regexp_match(v#>>'{}',
  '^https://sakupage-media-editor-qa[.][a-z0-9-]+[.]workers[.]dev/v1/([a-zA-Z0-9_-]+)/([a-f0-9-]{36})[.]webp$') as matched(parts)
 where parts[1]=p_site
$$;

create function public.hp_image_request_retirement_v1(p_actor uuid,p_site text,p_image uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare variant_ids text[];
begin
 if p_site is distinct from 'synthetic-hp-customer-qa-20261206' or p_image is null then raise sqlstate '42501';end if;
 if not exists(select 1 from public.service_staff where user_id=p_actor and role='owner' and active) then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites where id=p_site for update;
 if not found then raise sqlstate '42501';end if;
 select array_agg(v->>'id' order by v->>'id') into variant_ids
 from public.hp_product_image_catalog c cross join lateral jsonb_array_elements(c.document->'images') i
 cross join lateral jsonb_array_elements(i->'variants') v
 where c.site_id=p_site and i->>'state'='ready' and i->>'id'=p_image::text;
 if coalesce(cardinality(variant_ids),0)<>3 then raise sqlstate 'PT404';end if;

 if exists(select 1 from public.store_content d
  cross join lateral saku_ledger_private.hp_editor_media_refs_v1(d.content,p_site) as ref(id)
  where d.site_id=p_site and ref.id=any(variant_ids))
 or exists(select 1 from public.hp_published_versions d
  cross join lateral saku_ledger_private.hp_editor_media_refs_v1(d.content,p_site) as ref(id)
  where d.site_id=p_site and ref.id=any(variant_ids)) then raise sqlstate 'PT409';end if;

 insert into public.hp_image_retirement_requests_v1(site_id,image_id,actor_id,variant_ids)
 values(p_site,p_image,p_actor,variant_ids) on conflict(site_id,image_id) do nothing;
 if found then
  insert into public.sales_audit(actor_id,site_id,action,details)
  values(p_actor,p_site,'hp_image_retirement_requested',jsonb_build_object('imageId',p_image));
 end if;
 return true;
end;$$;

create function saku_ledger_private.hp_guard_retired_editor_media_v1()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.site_id is distinct from 'synthetic-hp-customer-qa-20261206' then return new;end if;
 perform 1 from public.demo_sites where id=new.site_id for update;
 if exists(select 1 from public.hp_image_retirement_requests_v1 r
  cross join lateral saku_ledger_private.hp_editor_media_refs_v1(new.content,new.site_id) as ref(id)
  where r.site_id=new.site_id and ref.id=any(r.variant_ids)) then raise sqlstate 'PT409';end if;
 return new;
end;$$;
create trigger hp_guard_retired_editor_media_v1 before insert or update of content on public.store_content
for each row execute function saku_ledger_private.hp_guard_retired_editor_media_v1();
create trigger hp_guard_retired_editor_media_v1 before insert or update of content on public.hp_published_versions
for each row execute function saku_ledger_private.hp_guard_retired_editor_media_v1();

-- Restore staging can keep private bytes. Catalog installation must reject retired IDs.
create function saku_ledger_private.hp_guard_retired_image_restore_v1()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.site_id is distinct from 'synthetic-hp-customer-qa-20261206' then return new;end if;
 perform 1 from public.demo_sites where id=new.site_id for update;
 if exists(select 1 from public.hp_image_retirement_requests_v1 r
  cross join lateral jsonb_array_elements(new.catalog->'images') image
  where r.site_id=new.site_id and r.image_id::text=image->>'id')then raise sqlstate 'PT409';end if;
 return new;
end;$$;
create trigger hp_guard_retired_image_restore_v1 before insert or update of catalog on public.hp_image_restored_catalogs_v1
for each row execute function saku_ledger_private.hp_guard_retired_image_restore_v1();
revoke all on function saku_ledger_private.hp_guard_retired_image_restore_v1() from public,anon,authenticated;
grant execute on function saku_ledger_private.hp_guard_retired_image_restore_v1() to service_role;

revoke all on function public.hp_image_request_retirement_v1(uuid,text,uuid),
 saku_ledger_private.hp_editor_media_refs_v1(jsonb,text),saku_ledger_private.hp_guard_retired_editor_media_v1()
 from public,anon,authenticated;
grant execute on function public.hp_image_request_retirement_v1(uuid,text,uuid),
 saku_ledger_private.hp_editor_media_refs_v1(jsonb,text),saku_ledger_private.hp_guard_retired_editor_media_v1() to service_role;
commit;
