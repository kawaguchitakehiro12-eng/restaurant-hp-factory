-- Additive TEST-only application setup reservations. No provider call, activation or data migration.
begin;
create table public.sales_setup_sessions(
 id uuid primary key,application_id uuid not null unique references public.sales_application_links(id),
 site_id text not null references public.demo_sites(id),customer_id text not null references public.customers(id),actor_id uuid not null,
 state text not null check(state in('customer_due','customer_processing','customer_unknown','setup_due','setup_processing','setup_unknown','created','verified')),
 customer_ref text check(customer_ref~'^cus_[A-Za-z0-9]+$'),setup_ref text unique check(setup_ref~'^seti_[A-Za-z0-9]+$'),
 method_ref text check(method_ref~'^pm_[A-Za-z0-9]+$'),card jsonb,verified_at timestamptz,
 customer_key uuid not null unique default gen_random_uuid(),setup_key uuid not null unique default gen_random_uuid(),
 revision bigint not null default 1 check(revision>0),created_at timestamptz not null default clock_timestamp(),
 check(state not in('setup_due','setup_processing','setup_unknown','created','verified')or customer_ref is not null),
 check(state not in('created','verified')or setup_ref is not null),
 check((state='verified')=(method_ref is not null and card is not null and verified_at is not null))
);
create index sales_setup_account_v4 on public.sales_setup_sessions(customer_id,created_at desc);
alter table public.sales_setup_sessions enable row level security;
revoke all on public.sales_setup_sessions from public,anon,authenticated;
grant select,insert,update on public.sales_setup_sessions to service_role;
create function public.sales_setup_guard_v4()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if tg_op='DELETE'then raise sqlstate '42501';end if;
 if(old.id,old.application_id,old.site_id,old.customer_id,old.actor_id,old.customer_key,old.setup_key,old.created_at)is distinct from(new.id,new.application_id,new.site_id,new.customer_id,new.actor_id,new.customer_key,new.setup_key,new.created_at)or old.state='verified'or new.revision<>old.revision+1 or(old.customer_ref is not null and old.customer_ref is distinct from new.customer_ref)or(old.setup_ref is not null and old.setup_ref is distinct from new.setup_ref)then raise sqlstate 'PT409';end if;
 return new;
end;$$;
create trigger sales_setup_proof_guard_v4 before update or delete on public.sales_setup_sessions for each row execute function public.sales_setup_guard_v4();
create function public.sales_setup_command_v4(p_actor uuid,p_application uuid,p_setup uuid,p_action text,p_data jsonb default '{}',p_revision bigint default null,p_request uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare l public.sales_application_links;s public.sales_setup_sessions;prior public.sales_actions;email text;site public.demo_sites;h text;result jsonb;existing_customer text;begin
 email:=saku_ledger_private.application_email_v3(p_actor);
 select * into l from public.sales_application_links where id=p_application;
 if not found then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites where id=l.site_id for update;
 select * into l from public.sales_application_links where id=p_application for update;
 select * into site from public.demo_sites where id=l.site_id;
 if l.recipient_email<>email or l.revoked_at is not null or l.consumed_at is not null or l.expires_at<=clock_timestamp()or l.bound_customer_id is null or site.customer_id is distinct from l.bound_customer_id or public.sales_authorize_v2(p_actor,l.site_id)<>'customer'then raise sqlstate '42501';end if;
 if p_setup is null or p_action is null or p_action not in('read','reserve','claim_customer','customer_ok','customer_unknown','claim_setup','setup_ok','setup_unknown','verified')or p_data is null or jsonb_typeof(p_data)<>'object'or octet_length(p_data::text)>4000 then raise sqlstate '22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(l.bound_customer_id,4));
 select * into s from public.sales_setup_sessions where application_id=p_application for update;
 if s.id is not null and(s.actor_id<>p_actor or s.customer_id<>l.bound_customer_id or s.id<>p_setup)then raise sqlstate 'PT409';end if;
 if p_action='read'then if s.id is null then raise sqlstate 'PT409';end if;return to_jsonb(s);end if;
 if p_request is null then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('setup_v4',p_actor,p_application,p_setup,p_action,p_data,p_revision)::text,'UTF8')),'hex');
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>l.site_id or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 if p_action='reserve'then
  if p_data<>'{}'or p_revision is not null then raise sqlstate '22023';end if;
  if s.id is not null then raise sqlstate 'PT409';end if;
  if exists(select 1 from public.sales_contracts where site_id=l.site_id and state in('pending','active','cancellation_requested'))then raise sqlstate 'PT409';end if;
  if exists(select 1 from public.sales_setup_sessions where customer_id=l.bound_customer_id and customer_ref is null)then raise sqlstate 'PT409'using message='Customer creation requires reconciliation';end if;
  select customer_ref into existing_customer from public.sales_setup_sessions where customer_id=l.bound_customer_id and customer_ref is not null order by created_at desc limit 1;
  insert into public.sales_setup_sessions(id,application_id,site_id,customer_id,actor_id,state,customer_ref)values(p_setup,l.id,l.site_id,l.bound_customer_id,p_actor,case when existing_customer is null then 'customer_due'else 'setup_due'end,existing_customer)returning * into s;
 else
  if s.id is null or p_revision is null or s.revision<>p_revision then raise sqlstate 'PT409';end if;
  if p_action in('claim_customer','claim_setup')then
   if p_data<>'{}'or s.state<>(case when p_action='claim_customer'then 'customer_due'else 'setup_due'end)then raise sqlstate 'PT409';end if;
   update public.sales_setup_sessions set state=case when p_action='claim_customer'then 'customer_processing'else 'setup_processing'end,revision=revision+1 where id=s.id returning * into s;
  elsif p_action in('customer_unknown','setup_unknown')then
   if p_data<>'{}'or s.state<>(case when p_action='customer_unknown'then 'customer_processing'else 'setup_processing'end)then raise sqlstate 'PT409';end if;
   update public.sales_setup_sessions set state=case when p_action='customer_unknown'then 'customer_unknown'else 'setup_unknown'end,revision=revision+1 where id=s.id returning * into s;
  elsif p_action='customer_ok'then
   if s.state not in('customer_processing','customer_unknown')or(p_data-array['customerId'])<>'{}'or jsonb_typeof(p_data->'customerId')is distinct from'string'or coalesce(p_data->>'customerId','')!~'^cus_[A-Za-z0-9]+$'then raise sqlstate '22023';end if;
   if exists(select 1 from public.sales_setup_sessions where customer_ref=p_data->>'customerId'and customer_id<>s.customer_id)then raise sqlstate 'PT409';end if;
   update public.sales_setup_sessions set customer_ref=p_data->>'customerId',state='setup_due',revision=revision+1 where id=s.id returning * into s;
  elsif p_action='setup_ok'then
   if s.state not in('setup_processing','setup_unknown')or(p_data-array['setupId'])<>'{}'or jsonb_typeof(p_data->'setupId')is distinct from'string'or coalesce(p_data->>'setupId','')!~'^seti_[A-Za-z0-9]+$'then raise sqlstate '22023';end if;
   update public.sales_setup_sessions set setup_ref=p_data->>'setupId',state='created',revision=revision+1 where id=s.id returning * into s;
  else
   if s.state<>'created'or(p_data-array['methodId','card'])<>'{}'or coalesce(p_data->>'methodId','')!~'^pm_[A-Za-z0-9]+$'or jsonb_typeof(p_data->'card')is distinct from'object'or((p_data->'card')-array['brand','last4','expiryMonth','expiryYear'])<>'{}'or jsonb_typeof(p_data#>'{card,brand}')is distinct from'string'or length(p_data#>>'{card,brand}')not between 1 and 40 or jsonb_typeof(p_data#>'{card,last4}')is distinct from'string'or coalesce(p_data#>>'{card,last4}','')!~'^[0-9]{4}$'or jsonb_typeof(p_data#>'{card,expiryMonth}')is distinct from'number'or coalesce(p_data#>>'{card,expiryMonth}','')!~'^(0?[1-9]|1[012])$'or jsonb_typeof(p_data#>'{card,expiryYear}')is distinct from'number'or coalesce(p_data#>>'{card,expiryYear}','')!~'^[2-9][0-9]{3}$'then raise sqlstate '22023';end if;
   update public.sales_setup_sessions set state='verified',method_ref=p_data->>'methodId',card=p_data->'card',verified_at=clock_timestamp(),revision=revision+1 where id=s.id returning * into s;
  end if;
 end if;
 result:=jsonb_build_object('saved',true,'replayed',false,'session',to_jsonb(s));
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,l.site_id,h,result);
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,l.site_id,'setup_'||p_action,jsonb_build_object('setupSessionId',s.id,'revision',s.revision,'state',s.state));return result;
end;$$;
revoke all on function public.sales_setup_guard_v4(),public.sales_setup_command_v4(uuid,uuid,uuid,text,jsonb,bigint,uuid)from public,anon,authenticated;
grant execute on function public.sales_setup_guard_v4(),public.sales_setup_command_v4(uuid,uuid,uuid,text,jsonb,bigint,uuid)to service_role;
commit;
