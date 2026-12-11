begin;
create table public.sales_document_backup_stage5_cursor_v1 (
 id boolean primary key default true check (id),
 after_document uuid,
 revision bigint not null default 0 check (revision >= 0),
 updated_at timestamptz not null default clock_timestamp()
);
alter table public.sales_document_backup_stage5_cursor_v1 enable row level security;
revoke all on public.sales_document_backup_stage5_cursor_v1 from public, anon, authenticated, service_role;
grant select, update on public.sales_document_backup_stage5_cursor_v1 to service_role;
insert into public.sales_document_backup_stage5_cursor_v1(id) values(true);

create function public.sales_document_backup_page_stage5_v1(p_actor uuid,p_after uuid,p_site text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_site is distinct from 'synthetic-stripe-notice-qa-20261207' or
  not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')
 then raise sqlstate '42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(page) order by page.document_id),'[]'::jsonb) from (
  select f.document_id,f.site_id,f.snapshot_sha,f.object_key,f.pdf_sha,f.byte_size,f.renderer,f.state,f.revision
  from public.sales_document_files f
  where f.site_id=p_site and f.state='verified' and (p_after is null or f.document_id>p_after)
  order by f.document_id limit 16
 ) page);
end;$$;
revoke all on function public.sales_document_backup_page_stage5_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.sales_document_backup_page_stage5_v1(uuid,uuid,text) to service_role;
commit;
