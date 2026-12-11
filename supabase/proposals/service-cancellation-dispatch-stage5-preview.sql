begin;
create function saku_ledger_private.guard_cancellation_dispatch_stage5_v1()
returns trigger language plpgsql security invoker set search_path='' as $$
declare notice public.sales_mail_outbox;
begin
 select * into notice from public.sales_mail_outbox where id=new.outbox_id;
 if not found or notice.kind<>'cancellation' then return new;end if;

 -- Match the same storefront lock used by cancellation and withdrawal commands.
 perform 1 from public.demo_sites where id=notice.site_id for update;
 if notice.payload->>'requestId' is null
  or notice.dedupe_key is distinct from (notice.payload->>'requestId')||':cancel'
  or not exists (
   select 1 from public.sales_contracts c
   where c.id::text=notice.payload->>'contractId' and c.site_id=notice.site_id
    and c.customer_id=notice.payload->>'customerId'
    and c.state in ('cancellation_requested','ended') and c.end_kind='voluntary'
    and c.ended_on::text=notice.payload->>'endOn'
    and not exists (
     select 1 from public.sales_mail_outbox later
     where later.site_id=notice.site_id and later.kind='cancellation'
      and later.payload->>'contractId'=c.id::text
      and (later.created_at,later.id)>(notice.created_at,notice.id)
    )
  ) then raise sqlstate 'PT409' using message='Cancellation notice is obsolete or unverified';end if;
 return new;
end;
$$;
revoke all on function saku_ledger_private.guard_cancellation_dispatch_stage5_v1() from public,anon,authenticated;
grant execute on function saku_ledger_private.guard_cancellation_dispatch_stage5_v1() to service_role;
create trigger sales_cancellation_dispatch_guard_stage5_v1
 before insert on public.sales_mail_dispatches
 for each row execute function saku_ledger_private.guard_cancellation_dispatch_stage5_v1();
commit;
