-- Isolated customer editor fixture. Apply after service-scheduler-v1.
begin;
create function saku_ledger_private.is_customer_editor_fixture_v1(p_site text)
returns boolean language sql immutable security invoker set search_path='' as $$
 select p_site is not distinct from 'synthetic-hp-customer-qa-20261206';
$$;
revoke all on function saku_ledger_private.is_customer_editor_fixture_v1(text) from public,anon,authenticated;
grant execute on function saku_ledger_private.is_customer_editor_fixture_v1(text) to service_role;

create function saku_ledger_private.deny_customer_editor_fixture_jobs_v1() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if saku_ledger_private.is_customer_editor_fixture_v1(new.site_id) then
  raise sqlstate '42501' using message='Editor fixture excluded from financial and outbound workloads';
 end if;
 return new;
end;$$;
revoke all on function saku_ledger_private.deny_customer_editor_fixture_jobs_v1() from public,anon,authenticated;
grant execute on function saku_ledger_private.deny_customer_editor_fixture_jobs_v1() to service_role;
create trigger customer_editor_fixture_no_invoices_v1 before insert or update of site_id on public.sales_invoices
for each row execute function saku_ledger_private.deny_customer_editor_fixture_jobs_v1();
create trigger customer_editor_fixture_no_mail_v1 before insert or update of site_id on public.sales_mail_outbox
for each row execute function saku_ledger_private.deny_customer_editor_fixture_jobs_v1();

create or replace function public.sales_due_sites_v1(p_actor uuid,p_after text default null,p_limit integer default 5)
returns jsonb language plpgsql security invoker set search_path=''as $$declare result jsonb;today date:=(clock_timestamp()at time zone'Asia/Tokyo')::date;begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 if p_limit is null or p_limit<1 or p_limit>5 or length(p_after)>200 then raise sqlstate '22023';end if;
 select coalesce(jsonb_agg(x.id order by x.id),'[]')into result from(
 select d.id from public.demo_sites d where not saku_ledger_private.is_customer_editor_fixture_v1(d.id) and(p_after is null or d.id>p_after)and exists(
 select 1 from public.sales_contracts c where c.site_id=d.id and c.state in('active','cancellation_requested','ended')and(
 (c.state='cancellation_requested'and c.ended_on<today)or
 (c.state='active'and c.reminder_on<=today and c.reminder_on=(date_trunc('month',c.start_on)+interval'6 months')::date and c.ended_on is null and not exists(select 1 from public.sales_mail_outbox m where m.dedupe_key='contract:'||c.id||':reminder:'||c.reminder_on))or
 exists(select 1 from generate_series(date_trunc('month',c.start_on),least(date_trunc('month',today)-interval'1 month',coalesce(date_trunc('month',c.ended_on),date_trunc('month',today))),interval'1 month')p where not exists(select 1 from public.sales_invoices i where i.site_id=c.site_id and i.period=p::date))
 ))order by d.id limit p_limit+1)x;
 return jsonb_build_object('items',(select coalesce(jsonb_agg(value order by ordinal),'[]')from jsonb_array_elements(result)with ordinality a(value,ordinal)where ordinal<=p_limit),'hasMore',jsonb_array_length(result)>p_limit);
end;$$;
commit;
