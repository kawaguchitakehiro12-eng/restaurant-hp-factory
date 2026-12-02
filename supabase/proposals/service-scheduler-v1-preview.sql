-- Bounded canonical ledger jobs only. No payment/provider/publication approval capability.
begin;
create table public.sales_job_runs(
 id uuid primary key,actor_id uuid not null references public.service_staff(user_id),
 state text not null check(state in('running','completed','unknown')),
 start_after text,next_after text,summary jsonb not null default '{}',
 started_at timestamptz not null default clock_timestamp(),finished_at timestamptz,
 check((state='running')=(finished_at is null)),check(jsonb_typeof(summary)='object')
);
alter table public.sales_job_runs enable row level security;
revoke all on public.sales_job_runs from public,anon,authenticated;
grant select,insert,update on public.sales_job_runs to service_role;
create unique index sales_job_one_unresolved_v1 on public.sales_job_runs((true))where state in('running','unknown');
create function saku_ledger_private.sales_job_guard_v1()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if TG_OP='DELETE'then raise sqlstate '42501';end if;
 if old.state<>'running'or new.id<>old.id or new.actor_id<>old.actor_id or new.started_at<>old.started_at or new.start_after is distinct from old.start_after or new.state not in('completed','unknown')then raise sqlstate '42501';end if;
 return new;
end;$$;
revoke all on function saku_ledger_private.sales_job_guard_v1()from public,anon,authenticated;
create trigger sales_job_guard_v1 before update or delete on public.sales_job_runs for each row execute function saku_ledger_private.sales_job_guard_v1();
create function public.sales_due_sites_v1(p_actor uuid,p_after text default null,p_limit integer default 5)
returns jsonb language plpgsql security invoker set search_path=''as $$declare result jsonb;today date:=(clock_timestamp()at time zone'Asia/Tokyo')::date;begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 if p_limit is null or p_limit<1 or p_limit>5 or length(p_after)>200 then raise sqlstate '22023';end if;
 select coalesce(jsonb_agg(x.id order by x.id),'[]')into result from(
 select d.id from public.demo_sites d where(p_after is null or d.id>p_after)and exists(
 select 1 from public.sales_contracts c where c.site_id=d.id and c.state in('active','cancellation_requested','ended')and(
 (c.state='cancellation_requested'and c.ended_on<today)or
 (c.state='active'and c.reminder_on<=today and c.reminder_on=(date_trunc('month',c.start_on)+interval'6 months')::date and c.ended_on is null and not exists(select 1 from public.sales_mail_outbox m where m.dedupe_key='contract:'||c.id||':reminder:'||c.reminder_on))or
 exists(select 1 from generate_series(date_trunc('month',c.start_on),least(date_trunc('month',today)-interval'1 month',coalesce(date_trunc('month',c.ended_on),date_trunc('month',today))),interval'1 month')p where not exists(select 1 from public.sales_invoices i where i.site_id=c.site_id and i.period=p::date))
 ))order by d.id limit p_limit+1)x;
 return jsonb_build_object('items',(select coalesce(jsonb_agg(value order by ordinal),'[]')from jsonb_array_elements(result)with ordinality a(value,ordinal)where ordinal<=p_limit),'hasMore',jsonb_array_length(result)>p_limit);
end;$$;
revoke all on function public.sales_due_sites_v1(uuid,text,integer)from public,anon,authenticated;
grant execute on function public.sales_due_sites_v1(uuid,text,integer)to service_role;
create function public.sales_job_run_v1(p_actor uuid,p_run uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path=''as $$declare r public.sales_job_runs;cursor text;begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 if p_run is null or p_action not in('claim','complete','unknown')or p_data is null or jsonb_typeof(p_data)<>'object'then raise sqlstate '22023';end if;
 perform pg_advisory_xact_lock(726181403::bigint);
 select *into r from public.sales_job_runs where id=p_run for update;
 if p_action='claim'then
  if p_data<>'{}'::jsonb then raise sqlstate '22023';end if;
  if found then if r.actor_id<>p_actor then raise sqlstate '42501';end if;return jsonb_build_object('runId',r.id,'state',r.state,'after',r.start_after,'replayed',true);end if;
  if exists(select 1 from public.sales_job_runs where state in('running','unknown'))then raise sqlstate 'PT409';end if;
  select next_after into cursor from public.sales_job_runs where state='completed'order by started_at desc,id desc limit 1;
  insert into public.sales_job_runs(id,actor_id,state,start_after)values(p_run,p_actor,'running',cursor)returning*into r;
  return jsonb_build_object('runId',r.id,'state',r.state,'after',r.start_after,'replayed',false);
 end if;
 if not found or r.actor_id<>p_actor then raise sqlstate '42501';end if;
 if r.state<>'running'then raise sqlstate 'PT409';end if;
 if p_data-'nextAfter'-'summary'<>'{}'::jsonb or not(p_data?'nextAfter')or jsonb_typeof(p_data->'summary')<>'object'or(p_data->>'nextAfter'is not null and(length(p_data->>'nextAfter')>200 or p_data->>'nextAfter'<=coalesce(r.start_after,'')))then raise sqlstate '22023';end if;
 if octet_length(p_data::text)>4000 then raise sqlstate '22023';end if;
 update public.sales_job_runs set state=case p_action when'complete'then'completed'else'unknown'end,next_after=case when p_action='complete'then p_data->>'nextAfter'else r.start_after end,summary=p_data->'summary',finished_at=clock_timestamp()where id=p_run;
 return jsonb_build_object('runId',p_run,'state',case p_action when'complete'then'completed'else'unknown'end,'saved',true);
end;$$;
revoke all on function public.sales_job_run_v1(uuid,uuid,text,jsonb)from public,anon,authenticated;
grant execute on function public.sales_job_run_v1(uuid,uuid,text,jsonb)to service_role;
commit;
