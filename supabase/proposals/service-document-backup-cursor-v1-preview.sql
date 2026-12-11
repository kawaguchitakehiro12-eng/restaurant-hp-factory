begin;
create table public.sales_document_backup_cursor_v1 (
  id boolean primary key default true check (id),
  after_document uuid,
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.sales_document_backup_cursor_v1 enable row level security;
revoke all on public.sales_document_backup_cursor_v1 from public, anon, authenticated;
grant select, update on public.sales_document_backup_cursor_v1 to service_role;
insert into public.sales_document_backup_cursor_v1(id) values(true);
commit;
