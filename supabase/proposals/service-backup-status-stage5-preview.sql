begin;
create function public.sales_stage5_backup_status_v1(p_actor uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select case when exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner') then
  jsonb_build_object(
   'verifiedBytes',(select coalesce(sum(ciphertext_bytes),0) from saku_ledger_private.stage5_backup_receipts_v1),
   'pendingCount',(select count(*) from saku_ledger_private.stage5_backup_snapshots_v1 s
    where not exists(select 1 from saku_ledger_private.stage5_backup_receipts_v1 r where r.generation=s.generation)),
   'recent',(select coalesce(jsonb_agg(jsonb_build_object('id',r.generation,'sha256',r.manifest_sha256,
     'bytes',r.ciphertext_bytes,'verifiedAt',r.verified_at) order by r.verified_at desc),'[]')
    from saku_ledger_private.stage5_backup_receipts_v1 r
    where r.verified_at >= statement_timestamp()-interval '100 days')
  ) end;
$$;
revoke all on function public.sales_stage5_backup_status_v1(uuid) from public,anon,authenticated;
grant execute on function public.sales_stage5_backup_status_v1(uuid) to service_role;
commit;
