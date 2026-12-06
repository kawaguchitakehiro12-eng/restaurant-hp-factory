-- Isolated Stripe Sandbox proposal. Existing payment readers must support replacement cards before activation.
begin;
create table saku_ledger_private.card_change_reservations_v1(
 id uuid primary key,
 contract_id uuid not null references public.sales_contracts(id),
 site_id text not null references public.demo_sites(id),
 actor_id uuid not null references auth.users(id),
 customer_ref text not null check(customer_ref ~ '^cus_[A-Za-z0-9]+$'),
 method_revision bigint not null,
 status text not null default 'reserved' check(status in ('reserved','processing','unknown','created','bound')),
 setup_ref text unique check(setup_ref ~ '^seti_[A-Za-z0-9]+$'),
 created_at timestamptz not null default clock_timestamp(),
 check((setup_ref is not null) = (status in ('created','bound')))
);
create unique index card_change_unresolved_contract_v1
 on saku_ledger_private.card_change_reservations_v1(contract_id) where status <> 'bound';
alter table saku_ledger_private.card_change_reservations_v1 enable row level security;
revoke all on saku_ledger_private.card_change_reservations_v1 from public,anon,authenticated;
grant select,insert on saku_ledger_private.card_change_reservations_v1 to service_role;
grant update(status,setup_ref) on saku_ledger_private.card_change_reservations_v1 to service_role;

create function public.sales_card_change_reserve_v1(p_actor uuid,p_site text,p_request uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.sales_contracts; customer text; r saku_ledger_private.card_change_reservations_v1;
begin
 if p_site is null or p_site !~ '^synthetic-stripe-[a-z0-9-]{1,80}$' or p_request is null then
  raise sqlstate '42501';
 end if;
 perform 1 from public.demo_sites where id=p_site for update;
 if public.sales_authorize_v2(p_actor,p_site) is distinct from 'customer' then raise sqlstate '42501'; end if;
 perform saku_ledger_private.application_email_v3(p_actor);
 select * into r from saku_ledger_private.card_change_reservations_v1 where id=p_request;
 if found then
  if r.actor_id<>p_actor or r.site_id<>p_site then raise sqlstate '42501'; end if;
  return to_jsonb(r);
 end if;
 select * into c from public.sales_contracts where site_id=p_site order by created_at desc,id desc limit 1 for update;
 if c.id is null or c.state not in('active','cancellation_requested','ended') then raise sqlstate 'PT409'; end if;
 if c.state='ended' or (c.ended_on is not null and clock_timestamp()>=(c.ended_on+1)::timestamp at time zone 'Asia/Tokyo') then
  if not exists(select 1 from public.sales_invoices where contract_id=c.id and saku_ledger_private.sales_balance_v2(id)>0) then
   raise sqlstate 'PT409';
  end if;
 end if;
 select s.customer_ref into customer from public.sales_setup_sessions s where s.setup_ref=c.setup_ref
  and s.site_id=p_site and s.customer_id=c.customer_id and s.state='verified';
 if customer is null then raise sqlstate 'PT409'; end if;
 insert into saku_ledger_private.card_change_reservations_v1(id,contract_id,site_id,actor_id,customer_ref,method_revision)
  values(p_request,c.id,p_site,p_actor,customer,c.method_revision) returning * into r;
 return to_jsonb(r);
end;$$;
revoke all on function public.sales_card_change_reserve_v1(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.sales_card_change_reserve_v1(uuid,text,uuid) to service_role;

create function public.sales_card_change_step_v1(
 p_actor uuid,p_site text,p_request uuid,p_action text,p_setup text default null,
 p_method text default null,p_card jsonb default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.sales_contracts; r saku_ledger_private.card_change_reservations_v1; claimed boolean:=false;
begin
 if p_site is null or p_site !~ '^synthetic-stripe-[a-z0-9-]{1,80}$' or
    p_action is null or p_action not in('read','claim','save_setup','unknown','bind') then raise sqlstate '42501'; end if;
 perform 1 from public.demo_sites where id=p_site for update;
 if public.sales_authorize_v2(p_actor,p_site) is distinct from 'customer' then raise sqlstate '42501'; end if;
 perform saku_ledger_private.application_email_v3(p_actor);
 select * into r from saku_ledger_private.card_change_reservations_v1
  where id=p_request and actor_id=p_actor and site_id=p_site for update;
 if not found then raise sqlstate '42501'; end if;
 if p_action='claim' and r.status='reserved' then
  update saku_ledger_private.card_change_reservations_v1 set status='processing' where id=r.id returning * into r;
  claimed:=true;
 elsif p_action='save_setup' then
  if p_setup is null or p_setup !~ '^seti_[A-Za-z0-9]+$' then raise sqlstate '22023'; end if;
  if r.status='processing' then
   update saku_ledger_private.card_change_reservations_v1 set status='created',setup_ref=p_setup where id=r.id returning * into r;
  elsif r.status not in('created','bound') or r.setup_ref is distinct from p_setup then raise sqlstate 'PT409'; end if;
 elsif p_action='unknown' and r.status='processing' then
  update saku_ledger_private.card_change_reservations_v1 set status='unknown' where id=r.id returning * into r;
 elsif p_action='bind' then
  if r.setup_ref is distinct from p_setup or r.status not in('created','bound') then raise sqlstate 'PT409'; end if;
  if r.status='created' then
   select * into c from public.sales_contracts where id=r.contract_id and site_id=p_site for update;
   if not found or c.method_revision<>r.method_revision or
      exists(select 1 from public.sales_contracts where site_id=p_site and (created_at,id)>(c.created_at,c.id)) or
      exists(select 1 from public.sales_payment_attempts a join public.sales_invoices i on i.id=a.invoice_id
       where i.contract_id=c.id and a.state in('pending','processing','unknown','requires_action')) then
    raise sqlstate 'PT409';
   end if;
   perform public.sales_bind_verified_card_v3(p_actor,c.id,c.revision,r.setup_ref,p_method,
    r.customer_ref,p_card,r.id,'stripe_test');
   update saku_ledger_private.card_change_reservations_v1 set status='bound' where id=r.id returning * into r;
  end if;
 end if;
 return to_jsonb(r)||jsonb_build_object('claimed',claimed);
end;$$;
revoke all on function public.sales_card_change_step_v1(uuid,text,uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sales_card_change_step_v1(uuid,text,uuid,text,text,text,jsonb) to service_role;

-- Call after locking the canonical contract and before issuing a new payment.
-- A historic setup still proves the Stripe customer, and a current replacement
-- must also have its own verified method binding at exactly this revision.
create function saku_ledger_private.stripe_current_card_customer_v1(
 p_contract uuid,p_method_revision bigint
) returns text language sql stable security invoker set search_path='' as $$
 select s.customer_ref
 from public.sales_contracts c
 join public.sales_setup_sessions s on s.setup_ref=c.setup_ref and s.site_id=c.site_id
  and s.customer_id=c.customer_id and s.state='verified'
 where c.id=p_contract and c.method_revision=p_method_revision and c.method_ref is not null
 and (
  s.method_ref=c.method_ref
  or exists(select 1 from public.sales_card_bindings b where b.contract_id=c.id
   and b.method_revision=c.method_revision and b.method_ref=c.method_ref and b.customer_ref=s.customer_ref)
 );
$$;
revoke all on function saku_ledger_private.stripe_current_card_customer_v1(uuid,bigint) from public,anon,authenticated;
grant execute on function saku_ledger_private.stripe_current_card_customer_v1(uuid,bigint) to service_role;
commit;
