begin;
create function public.sales_scheduler_health_history_v1(p_owner uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select case when exists(select 1 from public.service_staff where user_id=p_owner and active and role='owner')
 then coalesce((select jsonb_agg(jsonb_build_object('state',e.state,'observedAt',e.observed_at)
  order by e.observed_at desc) from (
   select state,observed_at from saku_ledger_private.scheduler_health_events_v1
   order by observed_at desc limit 10
  ) e),'[]'::jsonb) end;
$$;
revoke all on function public.sales_scheduler_health_history_v1(uuid) from public,anon,authenticated;
grant execute on function public.sales_scheduler_health_history_v1(uuid) to service_role;
commit;
