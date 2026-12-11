begin;
create function stage5_backup_reader.restore_safety()
returns jsonb language sql stable security definer set search_path='' as $$
 select public.sales_stage5_backup_restore_safety_v1((
  select user_id from public.service_staff where active and role='owner' order by user_id limit 1
 ));
$$;
revoke all on function stage5_backup_reader.restore_safety() from public,anon,authenticated,service_role;
grant execute on function stage5_backup_reader.restore_safety() to sakupage_stage5_backup_reader;
commit;
