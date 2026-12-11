begin;
create table saku_ledger_private.guest_support_actions_v1(
 request_id uuid primary key,
 ticket_id uuid not null references saku_ledger_private.guest_support_v1(id),
 actor_id uuid not null references public.service_staff(user_id),
 session_id uuid not null,
 revision integer not null check(revision>0),
 state text not null check(state in('open','in_progress','waiting_customer','closed')),
 reply_draft text check(reply_draft is null or length(btrim(reply_draft)) between 1 and 4000),
 created_at timestamptz not null default clock_timestamp(),
 unique(ticket_id,revision)
);
alter table saku_ledger_private.guest_support_actions_v1 enable row level security;
revoke all on saku_ledger_private.guest_support_actions_v1 from public,anon,authenticated,service_role;
grant select,insert on saku_ledger_private.guest_support_actions_v1 to service_role;
create trigger guest_support_actions_immutable_v1 before update or delete on saku_ledger_private.guest_support_actions_v1
 for each row execute function public.sales_append_only_v2();

create function public.sales_guest_support_workflow_v1(p_actor uuid,p_ticket uuid,p_reauth timestamptz,p_session uuid,
 p_request uuid default null,p_revision integer default null,p_state text default null,p_draft text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare current_revision integer; prior saku_ledger_private.guest_support_actions_v1; draft text; history jsonb;
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and role='owner' and active)
  or p_session is null or p_reauth is null or p_reauth>clock_timestamp()
  or p_reauth<clock_timestamp()-interval'5 minutes' then raise sqlstate '42501';end if;
 if p_request is not null then
  -- Lock the immutable intake row using a transaction lock keyed by its UUID.
  perform pg_advisory_xact_lock(hashtextextended('guest-workflow:'||p_ticket::text,0));
 end if;
 if not exists(select 1 from saku_ledger_private.guest_support_v1 where id=p_ticket) then raise sqlstate 'PT404';end if;
 if p_request is null then
  if p_revision is not null or p_state is not null or p_draft is not null then raise sqlstate '22023';end if;
  select coalesce(jsonb_agg(to_jsonb(recent) order by revision desc),'[]'::jsonb) into history from (
    select revision,state,reply_draft "replyDraft",created_at "createdAt"
    from saku_ledger_private.guest_support_actions_v1 where ticket_id=p_ticket order by revision desc limit 30
   ) recent;
  return jsonb_build_object('revision',coalesce((history->0->>'revision')::integer,0),
   'state',coalesce(history->0->>'state','open'),'history',history);
 end if;
 draft:=nullif(btrim(p_draft),'');
 if p_revision is null or p_revision not between 0 and 2147483646 or p_state is null
  or p_state not in('open','in_progress','waiting_customer','closed') or length(draft)>4000
  or p_state='waiting_customer' then raise sqlstate '22023';end if;
 select * into prior from saku_ledger_private.guest_support_actions_v1 where request_id=p_request;
 if found then
  if (prior.ticket_id,prior.actor_id,prior.revision,prior.state,prior.reply_draft)
   is distinct from(p_ticket,p_actor,p_revision+1,p_state,draft) then raise sqlstate 'PT409';end if;
  return jsonb_build_object('saved',true,'requestId',p_request,'revision',prior.revision);
 end if;
 select revision into current_revision from saku_ledger_private.guest_support_actions_v1
  where ticket_id=p_ticket order by revision desc limit 1;
 if coalesce(current_revision,0)<>p_revision then raise sqlstate 'PT409';end if;
 insert into saku_ledger_private.guest_support_actions_v1(request_id,ticket_id,actor_id,session_id,revision,state,reply_draft)
 values(p_request,p_ticket,p_actor,p_session,p_revision+1,p_state,draft) on conflict(request_id) do nothing;
 if not found then raise sqlstate 'PT409';end if;
 return jsonb_build_object('saved',true,'requestId',p_request,'revision',p_revision+1);
end;$$;
revoke all on function public.sales_guest_support_workflow_v1(uuid,uuid,timestamptz,uuid,uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.sales_guest_support_workflow_v1(uuid,uuid,timestamptz,uuid,uuid,integer,text,text) to service_role;
commit;
