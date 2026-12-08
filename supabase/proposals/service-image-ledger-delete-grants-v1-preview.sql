-- Apply only to the dedicated Preview database after all four ledgers exist.
-- These append-only workflows read or insert rows. They never delete rows.
begin;

revoke delete, truncate on table
  public.hp_image_backup_generations_v1,
  public.hp_image_restore_pages_v1,
  public.hp_image_restored_catalogs_v1,
  public.hp_image_retirement_requests_v1
from service_role;

do $check$
begin
  if exists (
    select 1
    from unnest(array[
      'public.hp_image_backup_generations_v1'::regclass,
      'public.hp_image_restore_pages_v1'::regclass,
      'public.hp_image_restored_catalogs_v1'::regclass,
      'public.hp_image_retirement_requests_v1'::regclass
    ]) as ledgers(relation)
    where has_table_privilege('service_role', relation, 'DELETE')
       or has_table_privilege('service_role', relation, 'TRUNCATE')
       or not has_table_privilege('service_role', relation, 'SELECT')
       or not has_table_privilege('service_role', relation, 'INSERT')
  ) then
    raise exception 'Image ledger privileges do not match the Preview policy';
  end if;
end
$check$;

commit;
