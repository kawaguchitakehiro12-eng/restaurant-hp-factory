begin;
create function public.sales_stage5_backup_capture_readonly_v1(
 p_actor uuid,p_generation text,p_snapshot jsonb default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved jsonb; captured_at timestamptz;
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')
 then raise sqlstate '42501';end if;
 if p_generation is null or p_generation !~ '^qa-[a-z0-9-]{1,64}$' then raise sqlstate '22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('sakupage:stage5-backup:'||p_generation,0));
 select snapshot into saved from saku_ledger_private.stage5_backup_snapshots_v1 where generation=p_generation;
 if found or p_snapshot is null then return saved;end if;
 if jsonb_typeof(p_snapshot) is distinct from 'object' or octet_length(p_snapshot::text)>10000000
  or jsonb_typeof(p_snapshot->'sites') is distinct from 'array' then raise sqlstate '22023';end if;
 if (select array_agg(site->>'id' order by site->>'id') from jsonb_array_elements(p_snapshot->'sites') site)
  is distinct from array['synthetic-hp-customer-qa-20261206','synthetic-stripe-notice-qa-20261207']
 then raise sqlstate '22023';end if;
 captured_at:=(p_snapshot->>'snapshotAt')::timestamptz;
 if captured_at is null or not isfinite(captured_at) or abs(extract(epoch from clock_timestamp()-captured_at))>90
 then raise sqlstate '22023';end if;
 insert into saku_ledger_private.stage5_backup_snapshots_v1 values(p_generation,p_snapshot);
 return p_snapshot;
end;
$$;
revoke all on function public.sales_stage5_backup_capture_readonly_v1(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.sales_stage5_backup_capture_readonly_v1(uuid,text,jsonb) to service_role;
commit;
