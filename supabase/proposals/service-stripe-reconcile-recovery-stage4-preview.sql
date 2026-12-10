begin;

-- Resolve a signed inbox event and an existing dispatch claim for a readback.
-- The server must verify the Stripe object's reservation metadata before applying it.
create function public.sales_stripe_reconcile_recovery_stage4_v1(
  p_actor uuid, p_account text, p_event text, p_reservation uuid
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  ev saku_ledger_private.stripe_sandbox_inbox_v1;
  binding jsonb;
  target_site constant text := 'synthetic-stripe-notice-qa-20261207';
begin
  perform public.sales_authorize_v2(p_actor,target_site,true);
  select * into ev from saku_ledger_private.stripe_sandbox_inbox_v1
  where account_id=p_account and event_id=p_event;
  if not found then return null; end if;

  if ev.event_type in ('payment_intent.succeeded','payment_intent.payment_failed') then
    select jsonb_build_object('operation','payment','attemptId',a.id,
      'customer',s.customer_ref,'amountYen',a.amount_yen)
    into strict binding
    from public.sales_payment_attempts a
    join public.sales_invoices i on i.id=a.invoice_id
    join public.sales_contracts c on c.id=i.contract_id and c.site_id=i.site_id
    join public.sales_setup_sessions s on s.setup_ref=c.setup_ref
      and s.site_id=c.site_id and s.customer_id=c.customer_id and s.state='verified'
    join saku_ledger_private.stripe_dispatch_claims_v1 d on d.operation='payment'
      and d.reservation_id=a.id and d.site_id=i.site_id
    left join saku_ledger_private.stripe_dispatch_receipts_v1 r on r.operation=d.operation
      and r.reservation_id=d.reservation_id
    where i.site_id=target_site and a.id=p_reservation
      and (a.provider_ref is null or a.provider_ref=ev.object_id)
      and (r.object_id is null or r.object_id=ev.object_id);
  elsif ev.event_type in ('refund.created','refund.updated','refund.failed') then
    select jsonb_build_object('operation','refund','refundId',r.id,'intentId',e.object_ref,
      'originalAttemptId',e.attempt_id,'originalAmountYen',e.amount_yen,
      'customer',s.customer_ref,'amountYen',r.amount_yen,'idempotencyKey','saku-refund:'||r.id)
    into strict binding
    from public.sales_refunds r
    join public.sales_payment_events e on e.id=r.payment_event_id and e.invoice_id=r.invoice_id
      and e.provider='stripe_test' and e.kind='payment_succeeded'
    join public.sales_invoices i on i.id=r.invoice_id
    join public.sales_contracts c on c.id=i.contract_id and c.site_id=i.site_id
    join public.sales_setup_sessions s on s.setup_ref=c.setup_ref
      and s.site_id=c.site_id and s.customer_id=c.customer_id and s.state='verified'
    join saku_ledger_private.stripe_dispatch_claims_v1 d on d.operation='refund'
      and d.reservation_id=r.id and d.site_id=i.site_id
    left join saku_ledger_private.stripe_dispatch_receipts_v1 q on q.operation=d.operation
      and q.reservation_id=d.reservation_id
    where i.site_id=target_site and r.id=p_reservation
      and (q.object_id is null or q.object_id=ev.object_id);
  end if;

  if binding is null then return null; end if;
  return jsonb_build_object('eventId',ev.event_id,'type',ev.event_type,
    'objectId',ev.object_id,'binding',binding);
exception when no_data_found or too_many_rows then
  return null;
end;
$$;

revoke all on function public.sales_stripe_reconcile_recovery_stage4_v1(uuid,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.sales_stripe_reconcile_recovery_stage4_v1(uuid,text,text,uuid)
  to service_role;
commit;
