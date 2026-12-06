begin;
create table saku_ledger_private.image_recovery_runs_v1(
 id uuid primary key,
 kind text not null check(kind in('reclaim','restore')),
 actor_id uuid not null references public.service_staff(user_id),
 state text not null default 'running' check(state in('running','unknown','complete','reviewed')),
 created_at timestamptz not null default clock_timestamp(),
 resolved_at timestamptz,
 review_reason text
);
create unique index image_recovery_one_unresolved_v1 on saku_ledger_private.image_recovery_runs_v1((true))
 where state in('running','unknown');
alter table saku_ledger_private.image_recovery_runs_v1 enable row level security;
revoke all on saku_ledger_private.image_recovery_runs_v1 from public,anon,authenticated,service_role;
grant select,insert on saku_ledger_private.image_recovery_runs_v1 to service_role;
grant update(state,resolved_at,review_reason) on saku_ledger_private.image_recovery_runs_v1 to service_role;

create function public.sales_image_recovery_fence_v1(p_actor uuid,p_run uuid,p_kind text,p_action text,
 p_reauth timestamptz,p_session uuid,p_review text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r saku_ledger_private.image_recovery_runs_v1; target text;
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and role='owner' and active)
  or p_session is null or p_reauth is null or p_reauth>clock_timestamp()
  or p_reauth<clock_timestamp()-interval'5 minutes' then raise sqlstate '42501';end if;
 if p_run is null or p_kind is null or p_kind not in('reclaim','restore') or p_action is null
  or p_action not in('claim','complete','unknown','review')
  or (p_action='review' and length(btrim(coalesce(p_review,''))) not between 1 and 1000)
  or (p_action<>'review' and p_review is not null) then raise sqlstate '22023';end if;
 perform pg_advisory_xact_lock(732619,3);
 select * into r from saku_ledger_private.image_recovery_runs_v1 where id=p_run;
 if found and (r.kind<>p_kind or r.actor_id<>p_actor) then raise sqlstate 'PT409';end if;
 if p_action='claim' then
  if found then return jsonb_build_object('state',r.state,'acquired',false);end if;
  if exists(select 1 from saku_ledger_private.image_recovery_runs_v1 where state in('running','unknown'))then
   return jsonb_build_object('state','blocked','acquired',false);
  end if;
  insert into saku_ledger_private.image_recovery_runs_v1(id,kind,actor_id) values(p_run,p_kind,p_actor);
  return jsonb_build_object('state','running','acquired',true);
 end if;
 if not found then raise sqlstate 'PT409';end if;
 target:=case when p_action='review' then 'reviewed' else p_action end;
 if r.state=target then
  if r.review_reason is distinct from btrim(p_review) then raise sqlstate 'PT409';end if;
  return jsonb_build_object('state',target,'acquired',false);
 end if;
 -- A crashed run stays fenced. Record unknown first, then reconcile the storage result before release.
 if (p_action='review' and r.state<>'unknown') or (p_action<>'review' and r.state<>'running') then
  raise sqlstate 'PT409';
 end if;
 update saku_ledger_private.image_recovery_runs_v1 set state=target,resolved_at=clock_timestamp(),
  review_reason=btrim(p_review) where id=p_run;
 return jsonb_build_object('state',target,'acquired',false);
end;$$;
revoke all on function public.sales_image_recovery_fence_v1(uuid,uuid,text,text,timestamptz,uuid,text) from public,anon,authenticated;
grant execute on function public.sales_image_recovery_fence_v1(uuid,uuid,text,text,timestamptz,uuid,text) to service_role;

create function public.sales_image_recovery_status_v1(p_actor uuid,p_reauth timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and role='owner' and active)
  or p_session is null or p_reauth is null or p_reauth>clock_timestamp()
  or p_reauth<clock_timestamp()-interval'5 minutes' then raise sqlstate '42501';end if;
 return (select jsonb_build_object('id',id,'kind',kind,'state',state,'createdAt',created_at)
  from saku_ledger_private.image_recovery_runs_v1 where state in('running','unknown'));
end;$$;
revoke all on function public.sales_image_recovery_status_v1(uuid,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.sales_image_recovery_status_v1(uuid,timestamptz,uuid) to service_role;
commit;
