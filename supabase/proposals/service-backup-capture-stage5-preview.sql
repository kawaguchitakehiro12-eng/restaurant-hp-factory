begin;
create table saku_ledger_private.stage5_backup_snapshots_v1(
 generation text primary key check(generation ~ '^qa-[a-z0-9-]{1,64}$'),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=10000000)
);
alter table saku_ledger_private.stage5_backup_snapshots_v1 enable row level security;
revoke all on saku_ledger_private.stage5_backup_snapshots_v1 from public,anon,authenticated,service_role;
grant select,insert on saku_ledger_private.stage5_backup_snapshots_v1 to service_role;

create function public.sales_stage5_backup_capture_v1(p_actor uuid,p_generation text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')
 then raise sqlstate '42501';end if;
 if p_generation is null or p_generation !~ '^qa-[a-z0-9-]{1,64}$'
 then raise sqlstate '22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('sakupage:stage5-backup:'||p_generation,0));
 select snapshot into result from saku_ledger_private.stage5_backup_snapshots_v1 where generation=p_generation;
 if found then return result;end if;
 result:=public.sales_stage5_backup_snapshot_v1(p_actor);
 if result is null then raise sqlstate 'PT409';end if;
 insert into saku_ledger_private.stage5_backup_snapshots_v1 values(p_generation,result);
 return result;
end;
$$;
revoke all on function public.sales_stage5_backup_capture_v1(uuid,text) from public,anon,authenticated;
grant execute on function public.sales_stage5_backup_capture_v1(uuid,text) to service_role;
commit;
