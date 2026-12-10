-- Discovery only. Reservation and dispatch still require the canonical transactions.
begin;
create function public.sales_stripe_autopay_due_stage4_v1(p_actor uuid,p_checked_on date default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare today date:=coalesce(p_checked_on,(clock_timestamp() at time zone 'Asia/Tokyo')::date);
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner') then raise sqlstate '42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(q) order by q."invoiceId") from (
  select i.id as "invoiceId",i.revision,d.kind,a.id as "pendingId" from public.sales_invoices i
  cross join lateral (select case
   when today=(i.period+interval'1 month 19 days')::date then 'normal'
   when today=(i.period+interval'1 month 24 days')::date then 'retry_1'
   when today=(i.period+interval'2 months 4 days')::date then 'retry_2' end as kind) d
  left join public.sales_payment_attempts a on a.invoice_id=i.id and a.kind=d.kind
  where i.site_id='synthetic-stripe-notice-qa-20261207' and i.state='issued'
   and i.arrears_confirmed_at is null and d.kind is not null and saku_ledger_private.sales_balance_v2(i.id)>0
   and (d.kind='normal' or exists(select 1 from public.sales_payment_attempts prior
    where prior.invoice_id=i.id and prior.kind=case d.kind when 'retry_1' then 'normal' else 'retry_1' end
     and prior.state in('failed','blocked')))
   and (a.id is null or(a.actor_id=p_actor and a.state='pending' and not exists(
    select 1 from saku_ledger_private.stripe_dispatch_claims_v1 c where c.operation='payment' and c.reservation_id=a.id)))
   and not exists(select 1 from public.sales_payment_attempts other where other.invoice_id=i.id
    and (a.id is null or other.id<>a.id) and other.state in('processing','unknown','requires_action','pending'))
  order by i.id limit 5
 ) q),'[]'::jsonb);
end;$$;
revoke all on function public.sales_stripe_autopay_due_stage4_v1(uuid,date) from public,anon,authenticated;
grant execute on function public.sales_stripe_autopay_due_stage4_v1(uuid,date) to service_role;
commit;
