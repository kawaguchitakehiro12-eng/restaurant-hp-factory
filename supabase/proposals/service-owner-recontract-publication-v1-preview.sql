-- Requires re-contract eligibility and versioned publication. Preview only.
begin;
create or replace function public.sales_owner_recontract_publish_v1(
 p_actor uuid,p_site text,p_reauthenticated_at timestamptz,p_session uuid,p_content_revision timestamptz
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 s public.demo_sites;
 draft public.store_content;
 eligibility jsonb;
 today date := (clock_timestamp() at time zone 'Asia/Tokyo')::date;
begin
 if p_site is null or p_site !~ '^synthetic-[a-zA-Z0-9_-]{1,90}$' then
  raise sqlstate '42501';
 end if;
 select * into s from public.demo_sites where id=p_site for update;
 perform public.sales_fresh_owner_v3(p_actor,p_site,p_reauthenticated_at,p_session);
 perform 1 from public.sales_contracts where site_id=p_site
  order by created_at desc,id desc limit 1 for update;
 select * into draft from public.store_content where site_id=p_site for update;
 eligibility := saku_ledger_private.recontract_restore_eligibility_v1(p_actor,p_site,p_reauthenticated_at,p_session);
 if eligibility->>'eligible' is distinct from 'true'
    or p_content_revision is null or draft.updated_at is distinct from p_content_revision
    or s.store_slug is null or s.store_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or not exists(select from public.sales_contracts
      where id=(eligibility->>'contractId')::uuid and start_on<=today
      and (ended_on is null or ended_on>=today)) then
  raise sqlstate 'PT409';
 end if;
 if saku_ledger_private.hp_publication_complete_v1(s.store_name,draft.content) is distinct from true then
  raise sqlstate 'PT422';
 end if;
 begin
  perform public.hp_content_validate_v3(p_site,draft.content);
 exception when sqlstate '42501' or sqlstate '22023' then
  raise sqlstate 'PT422' using message='Restored draft contains invalid image references';
 end;
 if exists(
  select from public.hp_image_retirement_requests_v1 reservation
  cross join lateral saku_ledger_private.hp_editor_media_refs_v1(draft.content,p_site) ref(id)
  where reservation.site_id=p_site and ref.id=any(reservation.variant_ids)
 ) then
  raise sqlstate 'PT422' using message='Restored draft contains a reserved image';
 end if;
 insert into public.hp_published_versions(
  site_id,customer_id,store_name,template_id,template_type,content,source_revision
 ) values(s.id,s.customer_id,s.store_name,s.template_id,s.template_type,draft.content,draft.updated_at)
 on conflict(site_id) do update set
  customer_id=excluded.customer_id,store_name=excluded.store_name,template_id=excluded.template_id,
  template_type=excluded.template_type,content=excluded.content,
  source_revision=excluded.source_revision,published_at=excluded.published_at;
 update public.demo_sites set publish_status='published',published_at=today,last_updated_at=today where id=p_site;
 insert into public.sales_audit(actor_id,site_id,action,details)
 values(p_actor,p_site,'owner_recontract_publication_restored',
  eligibility || jsonb_build_object('revision',draft.updated_at));
 return jsonb_build_object('visible',true,'slug',s.store_slug);
end;
$$;
revoke all on function public.sales_owner_recontract_publish_v1(uuid,text,timestamptz,uuid,timestamptz)
 from public,anon,authenticated;
grant execute on function public.sales_owner_recontract_publish_v1(uuid,text,timestamptz,uuid,timestamptz)
 to service_role;
commit;
