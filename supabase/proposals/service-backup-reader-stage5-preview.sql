begin;
-- Grant the NOLOGIN role to a separately provisioned QA reader only.
create role sakupage_stage5_backup_reader nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
create schema stage5_backup_reader;
revoke all on schema stage5_backup_reader from public;
grant usage on schema stage5_backup_reader to sakupage_stage5_backup_reader;

create function stage5_backup_reader.capture_fixture()
returns jsonb language sql stable security definer set search_path='' as $$
 select public.sales_stage5_backup_snapshot_v1((
  select user_id from public.service_staff where active and role='owner' order by user_id limit 1
 ));
$$;
revoke all on function stage5_backup_reader.capture_fixture() from public,anon,authenticated,service_role;
grant execute on function stage5_backup_reader.capture_fixture() to sakupage_stage5_backup_reader;
commit;
