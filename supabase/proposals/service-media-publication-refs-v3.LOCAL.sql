-- Local only. Apply after media-integration-v2 and publication-versions-v2.
begin;
alter table public.media_metadata add column draft_assets text[] not null default '{}';

create function saku_media_private.version_refs_v3(p_site text,p_content jsonb)
returns text[] language sql stable security invoker set search_path='' as $$
 select coalesce(array_agg(distinct a->>'id' order by a->>'id'),'{}')
 from public.media_metadata m cross join lateral jsonb_array_elements(m.state->'assets') a
 where m.site_id=p_site and a->>'state'='ready'
 and exists(select 1 from jsonb_path_query(p_content,'$.** ? (@.type() == "string")') value
  where value#>>'{}' ~ '^https://[^/]+/v1/[^/]+/[^/]+[.]webp$'
  and right(value#>>'{}',length('/v1/'||p_site||'/'||(a->>'id')||'.webp'))='/v1/'||p_site||'/'||(a->>'id')||'.webp');
$$;

create function saku_media_private.refresh_version_refs_v3(p_site text)
returns void language plpgsql security definer set search_path='' as $$
declare draft jsonb; version jsonb; draft_ids text[]; public_ids text[];
begin
 perform 1 from public.media_metadata where site_id=p_site for update;
 if not found then return;end if;
 select content into draft from public.store_content where site_id=p_site;
 select content into version from public.hp_published_versions where site_id=p_site;
 draft_ids:=saku_media_private.version_refs_v3(p_site,draft);
 -- Preserve legacy behavior for stores without a published-version row.
 public_ids:=saku_media_private.version_refs_v3(p_site,coalesce(version,draft));
 update public.media_metadata set draft_assets=draft_ids,published_assets=public_ids
 where site_id=p_site and (draft_assets,published_assets) is distinct from (draft_ids,public_ids);
end;$$;

create or replace function saku_media_private.content_refs() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform saku_media_private.refresh_version_refs_v3(case when tg_op='DELETE' then old.site_id else new.site_id end);
 return null;
end;$$;

create trigger media_version_refs_v3 after insert or update of content or delete on public.hp_published_versions
for each row execute function saku_media_private.content_refs();
create trigger media_draft_delete_refs_v3 after delete on public.store_content
for each row execute function saku_media_private.content_refs();

create or replace function saku_media_private.guard_referenced_assets() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from unnest(new.published_assets||new.draft_assets) id
   where not exists(select 1 from jsonb_array_elements(new.state->'assets') a
     where a->>'id'=id and a->>'state'='ready'))
 then raise exception 'MEDIA_ASSET_REFERENCED' using errcode='40001'; end if;
 return new;
end;$$;

revoke all on function saku_media_private.version_refs_v3(text,jsonb),
 saku_media_private.refresh_version_refs_v3(text) from public,anon,authenticated,service_role;
lock table public.store_content,public.hp_published_versions,public.media_metadata in share row exclusive mode;
select saku_media_private.refresh_version_refs_v3(site_id) from public.media_metadata;
commit;
