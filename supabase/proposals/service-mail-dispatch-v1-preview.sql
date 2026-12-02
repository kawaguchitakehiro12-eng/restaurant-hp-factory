-- Native TEST-only mail reservation ledger. No transport, scheduler or provider configuration is enabled.
begin;
create table public.sales_mail_dispatches(
 id uuid primary key,outbox_id uuid not null references public.sales_mail_outbox(id),actor_id uuid not null,
 envelope jsonb not null check(jsonb_typeof(envelope)='object'),envelope_sha text not null check(length(envelope_sha)=64),
 state text not null default 'claimed'check(state in('claimed','accepted','rejected','unknown')),provider_ref text unique,result_sha text,
 created_at timestamptz not null default clock_timestamp(),resolved_at timestamptz,revision bigint not null default 1 check(revision>0),check((state='accepted')=(provider_ref is not null)),check(provider_ref is null or provider_ref~'^[a-f0-9A-F]{8}(-[a-f0-9A-F]{4}){3}-[a-f0-9A-F]{12}$')
);
create unique index sales_mail_one_unresolved_v1 on public.sales_mail_dispatches(outbox_id)where state in('claimed','accepted','unknown');
create index sales_mail_quota_v1 on public.sales_mail_dispatches(created_at);
alter table public.sales_mail_dispatches enable row level security;
revoke all on public.sales_mail_dispatches from public,anon,authenticated;
grant select,insert,update on public.sales_mail_dispatches to service_role;
create function public.sales_mail_dispatch_guard_v1()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if tg_op='DELETE'then raise sqlstate '42501';end if;
 if(old.id,old.outbox_id,old.actor_id,old.envelope,old.envelope_sha,old.created_at)is distinct from(new.id,new.outbox_id,new.actor_id,new.envelope,new.envelope_sha,new.created_at)or new.revision<>old.revision+1 or old.state in('accepted','rejected')or(old.state='unknown'and new.state<>'accepted')or new.state='claimed'then raise sqlstate 'PT409';end if;return new;
end;$$;
create trigger sales_mail_dispatch_guard_v1 before update or delete on public.sales_mail_dispatches for each row execute function public.sales_mail_dispatch_guard_v1();
create function public.sales_mail_claim_v1(p_actor uuid,p_outbox uuid,p_request uuid,p_envelope jsonb,p_day_limit integer,p_month_limit integer,p_external_day integer,p_external_month integer,p_checked_at timestamptz)
returns jsonb language plpgsql security invoker set search_path=''as $$declare m public.sales_mail_outbox;d public.sales_mail_dispatches;h text;day_count bigint;month_count bigint;begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and role='owner'and active)then raise sqlstate '42501';end if;
 if p_request is null or p_outbox is null or p_envelope is null or jsonb_typeof(p_envelope)<>'object'or(p_envelope-array['from','to','subject','text','testOnly'])<>'{}'or octet_length(p_envelope::text)>100000 or position(chr(10)in(p_envelope->>'subject'))>0 or position(chr(13)in(p_envelope->>'subject'))>0 or p_envelope->'testOnly'is distinct from'true'::jsonb or jsonb_typeof(p_envelope->'subject')is distinct from'string'or length(btrim(p_envelope->>'subject'))not between 1 and 200 or jsonb_typeof(p_envelope->'text')is distinct from'string'or length(btrim(p_envelope->>'text'))not between 1 and 20000 or coalesce(p_envelope->>'to','')!~'^[^[:space:]<>@]+@[^[:space:]<>@]+[.]invalid$'or coalesce(p_envelope->>'from','')!~'^[^[:space:]<>@]+@[^[:space:]<>@]+[.]invalid$'then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(p_envelope::text,'UTF8')),'hex');
 -- Global quota lock, then parent HP before outbox/dispatch locks.
 perform pg_advisory_xact_lock(92736201);
 select * into m from public.sales_mail_outbox where id=p_outbox;
 if not found or m.payload->'testOnly'is distinct from'true'::jsonb then raise sqlstate '42501';end if;perform 1 from public.demo_sites where id=m.site_id for update;perform public.sales_authorize_v2(p_actor,m.site_id,true);
 select * into m from public.sales_mail_outbox where id=p_outbox for update;
 select * into d from public.sales_mail_dispatches where id=p_request;
 if found then if d.actor_id<>p_actor or d.outbox_id<>p_outbox or d.envelope_sha<>h then raise sqlstate 'PT409';end if;return jsonb_build_object('saved',true,'id',d.id,'state',d.state,'replayed',true);end if;
 if m.state not in('pending','failed')or exists(select 1 from public.sales_mail_dispatches where outbox_id=p_outbox and state in('claimed','accepted','unknown'))then raise sqlstate 'PT409';end if;
 if p_day_limit is null or p_day_limit not between 1 and 100 or p_month_limit is null or p_month_limit not between 1 and 3000 or p_external_day is null or p_external_day<0 or p_external_month is null or p_external_month<0 or p_checked_at is null or p_checked_at<clock_timestamp()-interval'60 seconds'or p_checked_at>clock_timestamp()then raise sqlstate '22023';end if;
 select count(*)filter(where created_at>=date_trunc('day',clock_timestamp()at time zone'UTC')at time zone'UTC'),count(*)into day_count,month_count from public.sales_mail_dispatches where created_at>=date_trunc('month',clock_timestamp()at time zone'UTC')at time zone'UTC';
 if day_count+p_external_day>=p_day_limit or month_count+p_external_month>=p_month_limit then raise sqlstate 'PT429';end if;
 insert into public.sales_mail_dispatches(id,outbox_id,actor_id,envelope,envelope_sha)values(p_request,p_outbox,p_actor,p_envelope,h)returning * into d;
 update public.sales_mail_outbox set state='processing'where id=m.id;
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,m.site_id,'mail_claim',jsonb_build_object('outboxId',m.id,'dispatchId',d.id,'dayReserved',day_count+1,'monthReserved',month_count+1,'testOnly',true));
 return jsonb_build_object('saved',true,'id',d.id,'state',d.state,'replayed',false);
end;$$;
create function public.sales_mail_result_v1(p_actor uuid,p_dispatch uuid,p_revision bigint,p_state text,p_provider_ref text,p_code text)
returns jsonb language plpgsql security invoker set search_path=''as $$declare d public.sales_mail_dispatches;m public.sales_mail_outbox;h text;begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and role='owner'and active)then raise sqlstate '42501';end if;
 if p_state is null or p_state not in('accepted','rejected','unknown')or p_code is null or p_code!~'^[A-Z0-9_]{1,80}$'or(p_state='accepted'and p_provider_ref is null)or(p_state<>'accepted'and p_provider_ref is not null)or(p_provider_ref is not null and p_provider_ref!~'^[a-f0-9A-F]{8}(-[a-f0-9A-F]{4}){3}-[a-f0-9A-F]{12}$')then raise sqlstate '22023';end if;
 select * into d from public.sales_mail_dispatches where id=p_dispatch;
 if not found then raise sqlstate '42501';end if;
 select * into m from public.sales_mail_outbox where id=d.outbox_id;perform 1 from public.demo_sites where id=m.site_id for update;perform public.sales_authorize_v2(p_actor,m.site_id,true);
 select * into m from public.sales_mail_outbox where id=d.outbox_id for update;
 select * into d from public.sales_mail_dispatches where id=p_dispatch for update;
 if d.actor_id<>p_actor then raise sqlstate '42501';end if;
 h:=encode(sha256(convert_to(jsonb_build_array(p_state,p_provider_ref,p_code)::text,'UTF8')),'hex');
 if d.result_sha=h then return jsonb_build_object('saved',true,'id',d.id,'state',d.state,'revision',d.revision,'replayed',true);end if;
 if p_revision is null or p_revision<>d.revision or d.state in('accepted','rejected')or(d.state='unknown'and p_state<>'accepted')then raise sqlstate 'PT409';end if;
 update public.sales_mail_dispatches set state=p_state,provider_ref=p_provider_ref,result_sha=h,resolved_at=clock_timestamp(),revision=revision+1 where id=d.id returning * into d;
 update public.sales_mail_outbox set state=case p_state when'accepted'then'sent'when'rejected'then'failed'else'unknown'end where id=m.id;
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,m.site_id,'mail_result',jsonb_build_object('outboxId',m.id,'dispatchId',d.id,'state',d.state,'code',p_code,'testOnly',true));
 return jsonb_build_object('saved',true,'id',d.id,'state',d.state,'revision',d.revision,'replayed',false);
end;$$;
revoke all on function public.sales_mail_dispatch_guard_v1(),public.sales_mail_claim_v1(uuid,uuid,uuid,jsonb,integer,integer,integer,integer,timestamptz),public.sales_mail_result_v1(uuid,uuid,bigint,text,text,text)from public,anon,authenticated;
grant execute on function public.sales_mail_dispatch_guard_v1(),public.sales_mail_claim_v1(uuid,uuid,uuid,jsonb,integer,integer,integer,integer,timestamptz),public.sales_mail_result_v1(uuid,uuid,bigint,text,text,text)to service_role;
commit;
