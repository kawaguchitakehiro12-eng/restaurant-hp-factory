begin;
create function public.sales_stage5_backup_restore_safety_v1(p_actor uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select case when exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner') then
  jsonb_build_object(
   'checkedThrough',statement_timestamp(),
   'tombstones',(select coalesce(jsonb_agg(jsonb_build_object('hpId',t.site_id,'deletedAt',t.deleted_at)),'[]')
     from saku_ledger_private.content_retention_tombstones_v1 t
     where t.site_id in('synthetic-hp-customer-qa-20261206','synthetic-stripe-notice-qa-20261207')),
   'retiredImageVariants',(select coalesce(jsonb_agg(jsonb_build_object('siteId',r.site_id,'variantIds',r.variant_ids)),'[]')
     from public.hp_image_retirement_requests_v1 r
     where r.site_id='synthetic-hp-customer-qa-20261206')
  ) end;
$$;
revoke all on function public.sales_stage5_backup_restore_safety_v1(uuid) from public,anon,authenticated;
grant execute on function public.sales_stage5_backup_restore_safety_v1(uuid) to service_role;
commit;
