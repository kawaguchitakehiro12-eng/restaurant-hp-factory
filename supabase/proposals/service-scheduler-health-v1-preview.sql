-- Preview operational health transition log. It does not claim or run jobs.
begin;
create table saku_ledger_private.scheduler_health_events_v1(
 observed_at timestamptz primary key,
 state text not null check(state in('healthy','missing','stale','unresolved','unavailable'))
);
alter table saku_ledger_private.scheduler_health_events_v1 enable row level security;
revoke all on saku_ledger_private.scheduler_health_events_v1 from public,anon,authenticated,service_role;
grant select,insert on saku_ledger_private.scheduler_health_events_v1 to service_role;

create table saku_ledger_private.scheduler_health_current_v1(
 singleton boolean primary key check(singleton),
 observed_at timestamptz not null,
 state text not null check(state in('healthy','missing','stale','unresolved','unavailable'))
);
alter table saku_ledger_private.scheduler_health_current_v1 enable row level security;
revoke all on saku_ledger_private.scheduler_health_current_v1 from public,anon,authenticated,service_role;
grant select,insert,update on saku_ledger_private.scheduler_health_current_v1 to service_role;

create function public.sales_scheduler_health_observe_v1(p_owner uuid,p_observed_at timestamptz,p_state text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare previous saku_ledger_private.scheduler_health_current_v1;
begin
 if not exists(select 1 from public.service_staff where user_id=p_owner and active and role='owner')
 then raise sqlstate '42501';end if;
 if p_state is null or p_state not in('healthy','missing','stale','unresolved','unavailable') or
  p_observed_at is null or not isfinite(p_observed_at) or abs(extract(epoch from (clock_timestamp()-p_observed_at)))>90
 then raise sqlstate '22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('sakupage:scheduler-health-v1',0));
 select * into previous from saku_ledger_private.scheduler_health_current_v1 where singleton;
 if previous.observed_at is not null and p_observed_at<=previous.observed_at
 then return jsonb_build_object('recorded',false,'state',previous.state);end if;
 insert into saku_ledger_private.scheduler_health_current_v1 values(true,p_observed_at,p_state)
 on conflict(singleton) do update set observed_at=excluded.observed_at,state=excluded.state;
 if previous.state is distinct from p_state then
  insert into saku_ledger_private.scheduler_health_events_v1 values(p_observed_at,p_state);
  return jsonb_build_object('recorded',true,'state',p_state);
 end if;
 return jsonb_build_object('recorded',false,'state',p_state);
end;$$;

create function public.sales_scheduler_health_latest_v1(p_owner uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.service_staff where user_id=p_owner and active and role='owner')
 then raise sqlstate '42501';end if;
 return (select jsonb_build_object('state',state,'observedAt',observed_at)
  from saku_ledger_private.scheduler_health_current_v1 where singleton);
end;$$;
revoke all on function public.sales_scheduler_health_observe_v1(uuid,timestamptz,text),
 public.sales_scheduler_health_latest_v1(uuid) from public,anon,authenticated;
grant execute on function public.sales_scheduler_health_observe_v1(uuid,timestamptz,text),
 public.sales_scheduler_health_latest_v1(uuid) to service_role;
commit;
