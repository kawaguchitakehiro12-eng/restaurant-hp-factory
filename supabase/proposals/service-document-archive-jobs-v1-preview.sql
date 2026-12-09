-- Capture fixture document issuance atomically. Apply after document metadata and access proposals.
begin;
create table saku_ledger_private.document_archive_jobs_v1(
 document_id uuid primary key references public.sales_documents(id),
 site_id text not null references public.demo_sites(id),
 state text not null default 'queued' check(state in('queued','running','retry','saved','review')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 due_at timestamptz not null default clock_timestamp(),
 lease uuid
);
alter table saku_ledger_private.document_archive_jobs_v1 enable row level security;
revoke all on saku_ledger_private.document_archive_jobs_v1 from public,anon,authenticated,service_role;
grant select,insert,update on saku_ledger_private.document_archive_jobs_v1 to service_role;
create index document_archive_jobs_due_v1 on saku_ledger_private.document_archive_jobs_v1(due_at,document_id)
 where state in('queued','running','retry');

create function saku_ledger_private.queue_document_archive_v1() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.site_id~'^synthetic-[a-zA-Z0-9_-]{1,90}$' then
  insert into saku_ledger_private.document_archive_jobs_v1(document_id,site_id) values(new.id,new.site_id);
 end if;
 return new;
end;$$;
revoke all on function saku_ledger_private.queue_document_archive_v1() from public,anon,authenticated;
grant execute on function saku_ledger_private.queue_document_archive_v1() to service_role;
create trigger document_archive_on_issue_v1 after insert on public.sales_documents
for each row execute function saku_ledger_private.queue_document_archive_v1();

create function public.sales_document_archive_claim_v1(p_actor uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb; now_at timestamptz:=clock_timestamp();
begin
 if p_lease is null or not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 with expired as (
  update saku_ledger_private.document_archive_jobs_v1 set state='review'
  where state='running' and attempts=5 and due_at<=now_at returning site_id,document_id
 ) insert into public.sales_audit(actor_id,site_id,action,details)
  select p_actor,site_id,'document_archive_review',jsonb_build_object('documentId',document_id,'reason','lease_expired') from expired;
 with candidates as (
  select j.document_id from saku_ledger_private.document_archive_jobs_v1 j
  where j.state in('queued','running','retry') and j.attempts<5 and j.due_at<=now_at
  order by j.due_at,j.document_id limit 3 for update skip locked
 ), claimed as (
  update saku_ledger_private.document_archive_jobs_v1 j
  set state='running',attempts=j.attempts+1,due_at=now_at+interval'5 minutes',lease=p_lease
  from candidates c where c.document_id=j.document_id returning j.document_id,j.site_id
 ) select coalesce(jsonb_agg(jsonb_build_object('documentId',document_id,'siteId',site_id)),'[]'::jsonb) into result from claimed;
 return result;
end;$$;

create function public.sales_document_archive_finish_v1(p_actor uuid,p_lease uuid,p_document uuid,p_success boolean)
returns text language plpgsql security invoker set search_path='' as $$
declare job saku_ledger_private.document_archive_jobs_v1;
begin
 if p_success is null or not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 if p_success and not exists(select 1 from public.sales_document_files where document_id=p_document and state='verified')
 then raise sqlstate 'PT409';end if;
 update saku_ledger_private.document_archive_jobs_v1 set
  state=case when p_success then 'saved' when attempts=5 then 'review' else 'retry' end,
  due_at=clock_timestamp()+make_interval(mins=>5*attempts*attempts)
 where document_id=p_document and lease=p_lease and state='running' returning * into job;
 if found and (job.state='review' or (job.state='retry' and job.attempts=1))then
  insert into public.sales_audit(actor_id,site_id,action,details)
   values(p_actor,job.site_id,'document_archive_'||job.state,jsonb_build_object('documentId',job.document_id,'attempts',job.attempts));
 end if;
 return job.state;
end;$$;

create function public.sales_document_archive_status_v1(p_actor uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 return (select jsonb_build_object('retry',count(*) filter(where state='retry'),'review',count(*) filter(where state='review'))
  from saku_ledger_private.document_archive_jobs_v1 where state in('retry','review'));
end;$$;
create function public.sales_document_backup_page_v1(p_actor uuid,p_after uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(page) order by page.document_id),'[]'::jsonb) from (
  select f.document_id,f.site_id,f.snapshot_sha,f.object_key,f.pdf_sha,f.byte_size,f.renderer,f.state,f.revision
  from public.sales_document_files f where f.state='verified' and f.site_id~'^synthetic-[a-zA-Z0-9_-]{1,90}$'
   and (p_after is null or f.document_id>p_after)
  order by f.document_id limit 16
 ) page);
end;$$;
revoke all on function public.sales_document_archive_claim_v1(uuid,uuid),public.sales_document_archive_finish_v1(uuid,uuid,uuid,boolean),
 public.sales_document_archive_status_v1(uuid),public.sales_document_backup_page_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.sales_document_archive_claim_v1(uuid,uuid),public.sales_document_archive_finish_v1(uuid,uuid,uuid,boolean),
 public.sales_document_archive_status_v1(uuid),public.sales_document_backup_page_v1(uuid,uuid) to service_role;
commit;
