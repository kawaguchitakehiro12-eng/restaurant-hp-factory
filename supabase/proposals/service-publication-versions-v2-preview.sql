-- Preview rollout. Apply after service-publication-required-inputs-v1-preview.sql.
begin;
create table public.hp_published_versions (
 site_id text primary key references public.demo_sites(id) on delete cascade,
 customer_id text not null,
 store_name text not null,
 template_id text not null,
 template_type text not null,
 content jsonb not null check(jsonb_typeof(content)='object'),
 source_revision timestamptz not null,
 published_at timestamptz not null default clock_timestamp()
);
alter table public.hp_published_versions enable row level security;
revoke all on public.hp_published_versions from public,anon,authenticated,service_role;
grant select,insert,update on public.hp_published_versions to service_role;

-- Lock the write paths during the baseline copy, preserving currently served content.
lock table public.demo_sites,public.store_content in share mode;
insert into public.hp_published_versions(site_id,customer_id,store_name,template_id,template_type,content,source_revision)
select s.id,s.customer_id,s.store_name,s.template_id,s.template_type,c.content,c.updated_at
from public.demo_sites s join public.store_content c on c.site_id=s.id
where s.id~'^synthetic-[a-zA-Z0-9_-]{1,90}$' and s.site_contract_status='contracted'
 and s.customer_id is not null and s.publish_status='published' and exists(select 1 from public.sales_contracts where site_id=s.id and state<>'pending')
 and saku_ledger_private.hp_publication_complete_v1(s.store_name,c.content);

-- Existing operational resume reuses the published version. An explicit v2 publication
-- separately validates the current draft before it can replace that version.
create or replace function saku_ledger_private.hp_publication_site_guard_v1() returns trigger
language plpgsql security invoker set search_path='' as $$
declare snapshot public.hp_published_versions;
begin
 if new.id~'^synthetic-[a-zA-Z0-9_-]{1,90}$' and new.site_contract_status='contracted'
  and new.publish_status='published'
  and exists(select 1 from public.sales_contracts where site_id=new.id and state<>'pending') then
  select * into snapshot from public.hp_published_versions where site_id=new.id and customer_id=new.customer_id;
  if found then
   if not saku_ledger_private.hp_publication_complete_v1(snapshot.store_name,snapshot.content)
    then raise sqlstate 'PT422';end if;
  elsif not saku_ledger_private.hp_publication_complete_v1(new.store_name,
     (select content from public.store_content where site_id=new.id)) then
   raise sqlstate 'PT422';
  end if;
 end if;
 return new;
end;$$;

create or replace function saku_ledger_private.hp_publication_content_guard_v1() returns trigger
language plpgsql security invoker set search_path='' as $$
declare site public.demo_sites; affected_site text;
begin
 affected_site:=case when tg_op='DELETE' then old.site_id else new.site_id end;
 if affected_site~'^synthetic-[a-zA-Z0-9_-]{1,90}$' then
  select * into site from public.demo_sites where id=affected_site for update;
  if site.site_contract_status='contracted' and site.publish_status='published'
   and exists(select 1 from public.sales_contracts where site_id=site.id and state<>'pending')
   and (tg_op='DELETE' or (
     not exists(select 1 from public.hp_published_versions where site_id=site.id)
     and not saku_ledger_private.hp_publication_complete_v1(site.store_name,new.content)
   )) then raise sqlstate 'PT422';end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end;$$;

-- Keeping a published copy must not bypass content retention or a site purge.
create function saku_ledger_private.hp_delete_retained_version_v2() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.hp_published_versions where site_id=old.site_id;
 return old;
end;$$;
revoke all on function saku_ledger_private.hp_delete_retained_version_v2() from public,anon,authenticated,service_role;
create trigger hp_delete_retained_version_v2 after delete on public.store_content
for each row execute function saku_ledger_private.hp_delete_retained_version_v2();

create function public.sales_customer_publication_v2(p_actor uuid,p_site text,p_visible boolean,p_content_revision timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.demo_sites; draft public.store_content; result jsonb; changed boolean;
begin
 -- Reuse the contract, actor, status and revision checks and their lock order.
 result:=public.sales_customer_publication_v1(p_actor,p_site,p_visible,p_content_revision);
 if not p_visible then return result;end if;
 select * into strict s from public.demo_sites where id=p_site;
 select * into strict draft from public.store_content where site_id=p_site;
 if not saku_ledger_private.hp_publication_complete_v1(s.store_name,draft.content)
  then raise sqlstate 'PT422';end if;
 insert into public.hp_published_versions(site_id,customer_id,store_name,template_id,template_type,content,source_revision)
 values(s.id,s.customer_id,s.store_name,s.template_id,s.template_type,draft.content,draft.updated_at)
 on conflict(site_id) do update set
  customer_id=excluded.customer_id,store_name=excluded.store_name,template_id=excluded.template_id,template_type=excluded.template_type,
  content=excluded.content,source_revision=excluded.source_revision,published_at=excluded.published_at
 where (hp_published_versions.customer_id,hp_published_versions.source_revision,hp_published_versions.store_name,hp_published_versions.template_id,hp_published_versions.template_type)
 is distinct from (excluded.customer_id,excluded.source_revision,excluded.store_name,excluded.template_id,excluded.template_type);
 changed:=found;
 if changed then
  insert into public.sales_audit(actor_id,site_id,action,details)
   values(p_actor,s.id,'customer_publication_version_saved',jsonb_build_object('revision',draft.updated_at));
 end if;
 return result;
end;$$;
revoke all on function public.sales_customer_publication_v2(uuid,text,boolean,timestamptz) from public,anon,authenticated;
grant execute on function public.sales_customer_publication_v2(uuid,text,boolean,timestamptz) to service_role;
commit;
