-- Isolated owner-started contract original rehearsal; no scheduler or automatic send.
begin;
create function public.sales_document_archive_claim_stage3_v1(p_actor uuid,p_lease uuid,p_site text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb; now_at timestamptz:=clock_timestamp();
begin
 if p_site is distinct from 'synthetic-stripe-notice-qa-20261207' or p_lease is null or not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 with expired as (
  update saku_ledger_private.document_archive_jobs_v1 set state='review'
  where site_id=p_site and state='running' and attempts=5 and due_at<=now_at returning site_id,document_id
 ) insert into public.sales_audit(actor_id,site_id,action,details)
  select p_actor,site_id,'document_archive_review',jsonb_build_object('documentId',document_id,'reason','lease_expired') from expired;
 with candidates as (
  select j.document_id from saku_ledger_private.document_archive_jobs_v1 j
  where j.site_id=p_site and j.state in('queued','running','retry') and j.attempts<5 and j.due_at<=now_at
  order by j.due_at,j.document_id limit 3 for update skip locked
 ), claimed as (
  update saku_ledger_private.document_archive_jobs_v1 j
  set state='running',attempts=j.attempts+1,due_at=now_at+interval'5 minutes',lease=p_lease
  from candidates c where c.document_id=j.document_id returning j.document_id,j.site_id
 ) select coalesce(jsonb_agg(jsonb_build_object('documentId',document_id,'siteId',site_id)),'[]'::jsonb) into result from claimed;
 return result;
end;$$;
revoke all on function public.sales_document_archive_claim_stage3_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.sales_document_archive_claim_stage3_v1(uuid,uuid,text) to service_role;
commit;
