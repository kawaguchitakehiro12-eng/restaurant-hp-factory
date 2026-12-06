-- Apply only after the card change reservation/current-card resolver proposal.
begin;
create or replace function public.sales_claim_stripe_dispatch_v1(p_actor uuid,p_operation text,p_id uuid,p_reauth timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare site text; invoice_id uuid; payload jsonb; attempt_kind text;
begin
 if p_id is null or p_operation is null or p_operation not in('payment','refund') then raise sqlstate '22023';end if;
 if p_operation='payment' then
  select i.site_id,i.id,a.kind into site,invoice_id,attempt_kind from public.sales_payment_attempts a
   join public.sales_invoices i on i.id=a.invoice_id where a.id=p_id;
 else
  select i.site_id,i.id into site,invoice_id from public.sales_refunds r join public.sales_invoices i on i.id=r.invoice_id where r.id=p_id;
 end if;
 if site is null or site!~'^synthetic-stripe-[a-z0-9-]{1,80}$' then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites where id=site for update;
 if p_operation='refund' or attempt_kind='manual' then perform public.sales_fresh_owner_v3(p_actor,site,p_reauth,p_session);
 else perform public.sales_authorize_v2(p_actor,site,true);end if;
 perform 1 from public.sales_invoices where id=invoice_id and site_id=site for update;
 if exists(select 1 from saku_ledger_private.stripe_dispatch_claims_v1
  where operation=p_operation and reservation_id=p_id)then return jsonb_build_object('outcome','replayed');end if;

 if p_operation='payment' then
  select jsonb_build_object('operation','payment','attemptId',a.id,'customer',saku_ledger_private.stripe_current_card_customer_v1(c.id,a.method_revision),'method',c.method_ref,
   'amountYen',a.amount_yen,'idempotencyKey',a.idempotency_key) into payload
  from public.sales_payment_attempts a join public.sales_invoices i on i.id=a.invoice_id
  join public.sales_contracts c on c.id=i.contract_id and c.site_id=i.site_id
  join public.sales_setup_sessions s on s.setup_ref=c.setup_ref and s.site_id=c.site_id and s.customer_id=c.customer_id
  where a.id=p_id and a.actor_id=p_actor and a.kind in('normal','retry_1','retry_2','manual') and a.state='pending'
   and a.provider_ref is null and a.method_revision=c.method_revision and saku_ledger_private.stripe_current_card_customer_v1(c.id,a.method_revision) is not null
   and i.state='issued' and a.amount_yen=saku_ledger_private.sales_balance_v2(i.id)
   and a.idempotency_key='saku-v2:'||a.id;
 else
  select jsonb_build_object('operation','refund','refundId',r.id,'intentId',e.object_ref,'originalAttemptId',a.id,
   'customer',s.customer_ref,'originalAmountYen',e.amount_yen,'amountYen',r.amount_yen,'idempotencyKey','saku-refund:'||r.id)
  into payload from public.sales_refunds r join public.sales_payment_events e on e.id=r.payment_event_id
  join public.sales_payment_attempts a on a.id=e.attempt_id and a.invoice_id=r.invoice_id
  join public.sales_invoices i on i.id=r.invoice_id
  join public.sales_contracts c on c.id=i.contract_id and c.site_id=i.site_id
  join public.sales_setup_sessions s on s.setup_ref=c.setup_ref and s.site_id=c.site_id and s.customer_id=c.customer_id
  where r.id=p_id and r.actor_id=p_actor and r.state='requested' and e.kind='payment_succeeded'
   and e.provider='stripe_test' and e.invoice_id=r.invoice_id and a.provider_ref=e.object_ref and s.state='verified'
   and r.amount_yen<=i.paid_yen-i.refunded_yen;
 end if;
 if payload is null then return jsonb_build_object('outcome','blocked');end if;
 insert into saku_ledger_private.stripe_dispatch_claims_v1(operation,reservation_id,site_id,actor_id)
  values(p_operation,p_id,site,p_actor);
 return jsonb_build_object('outcome','claimed','data',payload);
end;$$;
create or replace function public.sales_stripe_customer_payment_v1(
 p_actor uuid,p_site text,p_invoice uuid,p_attempt uuid,p_revision bigint,p_action text,
 p_intent text default null,p_status text default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare i public.sales_invoices; a public.sales_payment_attempts; c public.sales_contracts;
 stripe_customer text; receipt saku_ledger_private.stripe_dispatch_receipts_v1;
begin
 if p_site is null or p_site!~'^synthetic-stripe-[a-z0-9-]{1,80}$' then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites where id=p_site for update;
 if public.sales_authorize_v2(p_actor,p_site) is distinct from 'customer' then raise sqlstate '42501';end if;
 select * into i from public.sales_invoices where id=p_invoice and site_id=p_site for update;
 if not found then raise sqlstate '42501';end if;
 select * into c from public.sales_contracts where id=i.contract_id and site_id=p_site for update;
 stripe_customer:=saku_ledger_private.stripe_current_card_customer_v1(c.id,c.method_revision);
 if p_action='start' then
  if stripe_customer is null then raise sqlstate 'PT409';end if;
  perform public.sales_request_payment_v2(p_actor,p_invoice,'customer',p_attempt,p_revision);
 end if;
 select * into a from public.sales_payment_attempts where id=p_attempt and invoice_id=p_invoice and actor_id=p_actor and kind='customer';
 if not found and p_action='resume' and p_attempt is null then
  select * into a from public.sales_payment_attempts where invoice_id=p_invoice and actor_id=p_actor and kind='customer'
   and state in('pending','unknown','processing','requires_action');
  if not found then return jsonb_build_object('outcome','none');end if;
  p_attempt:=a.id;
 end if;
 if a.id is null and p_action='resume' then return jsonb_build_object('outcome','none');end if;
 if a.id is null then raise sqlstate '42501';end if;
 if a.state in('succeeded','failed','blocked') then return jsonb_build_object('outcome',a.state);end if;
 if i.state<>'issued' or a.amount_yen<>saku_ledger_private.sales_balance_v2(i.id)
  or a.method_revision<>c.method_revision or stripe_customer is null then raise sqlstate 'PT409';end if;
 if p_action='start' then
  insert into saku_ledger_private.stripe_dispatch_claims_v1(operation,reservation_id,site_id,actor_id)
   values('payment',p_attempt,p_site,p_actor) on conflict do nothing;
  if found then
   return jsonb_build_object('outcome','claimed','customer',stripe_customer,'method',c.method_ref,'amountYen',a.amount_yen,
    'idempotencyKey',a.idempotency_key);
  end if;
 elsif p_action='record' then
  if p_intent is null or p_intent!~'^pi_[A-Za-z0-9]+$' or p_status is null
   or p_status not in('requires_action','requires_confirmation','requires_payment_method','processing','succeeded')
   or not exists(select 1 from saku_ledger_private.stripe_dispatch_claims_v1 where operation='payment'
    and reservation_id=p_attempt and actor_id=p_actor and site_id=p_site) then raise sqlstate 'PT409';end if;
  insert into saku_ledger_private.stripe_dispatch_receipts_v1(operation,reservation_id,state,object_id,provider_state)
   values('payment',p_attempt,'submitted',p_intent,p_status) on conflict do nothing;
 elsif p_action is distinct from 'resume' then raise sqlstate '22023';end if;
 select * into receipt from saku_ledger_private.stripe_dispatch_receipts_v1
  where operation='payment' and reservation_id=p_attempt and state='submitted';
 if not found then return jsonb_build_object('outcome','unknown');end if;
 if p_action='record' and receipt.object_id is distinct from p_intent then raise sqlstate 'PT409';end if;
 return jsonb_build_object('outcome','submitted','attemptId',a.id,'intentId',receipt.object_id,'customer',stripe_customer,'amountYen',a.amount_yen);
end;$$;
commit;
