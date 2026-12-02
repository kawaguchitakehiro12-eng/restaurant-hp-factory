-- Private original-PDF metadata only. No object connection/upload/deletion or old document change.
begin;
create table public.sales_document_files(
 document_id uuid primary key references public.sales_documents(id),site_id text not null references public.demo_sites(id),snapshot_sha text not null check(length(snapshot_sha)=64),
 object_key text not null unique,pdf_sha text not null check(pdf_sha~'^[a-f0-9]{64}$'),byte_size bigint not null check(byte_size between 10 and 10000000),
 renderer text not null check(renderer in('document-v1','contract-v2')),state text not null default 'reserved'check(state in('reserved','verified')),
 created_by uuid not null,created_at timestamptz not null default clock_timestamp(),verified_at timestamptz,revision bigint not null default 1 check(revision>0),
 check((state='verified')=(verified_at is not null))
);
alter table public.sales_document_files enable row level security;
revoke all on public.sales_document_files from public,anon,authenticated;
grant select,insert,update on public.sales_document_files to service_role;
create function public.sales_document_file_guard_v1()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if tg_op='DELETE'then raise sqlstate '42501';end if;
 if not exists(select 1 from public.sales_documents d where d.id=new.document_id and d.site_id=new.site_id and d.sha256=new.snapshot_sha)then raise sqlstate '42501';end if;
 if new.object_key is distinct from'private-documents/'||encode(sha256(convert_to(new.site_id,'UTF8')),'hex')||'/'||new.document_id||'/'||new.pdf_sha||'.pdf'then raise sqlstate '22023';end if;
 if tg_op='UPDATE'and((old.document_id,old.site_id,old.snapshot_sha,old.object_key,old.pdf_sha,old.byte_size,old.renderer,old.created_by,old.created_at)is distinct from(new.document_id,new.site_id,new.snapshot_sha,new.object_key,new.pdf_sha,new.byte_size,new.renderer,new.created_by,new.created_at)or old.state='verified'or new.state<>'verified'or new.revision<>old.revision+1)then raise sqlstate 'PT409';end if;
 return new;
end;$$;
create trigger sales_document_file_guard_v1 before insert or update or delete on public.sales_document_files for each row execute function public.sales_document_file_guard_v1();
create function public.sales_document_file_read_v1(p_actor uuid,p_site text,p_document uuid)returns jsonb language plpgsql security invoker set search_path=''as $$begin
 perform public.sales_authorize_v2(p_actor,p_site);
 if not exists(select 1 from public.sales_documents where id=p_document and site_id=p_site)then raise sqlstate '42501';end if;
 return(select to_jsonb(f)from public.sales_document_files f where document_id=p_document and site_id=p_site);
end;$$;
create function public.sales_document_file_write_v1(p_actor uuid,p_site text,p_document uuid,p_action text,p_data jsonb,p_revision bigint default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare d public.sales_documents;f public.sales_document_files;expected_renderer text;begin
 perform public.sales_authorize_v2(p_actor,p_site);
 if p_action is null or p_action not in('reserve','verify')or p_data is null or jsonb_typeof(p_data)<>'object'then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=p_site for update;perform public.sales_authorize_v2(p_actor,p_site);
 select * into d from public.sales_documents where id=p_document and site_id=p_site;
 if not found then raise sqlstate '42501';end if;
 expected_renderer:=case when d.kind='contract_confirmation'and d.document#>>'{sourcePayload,version}'='2'then'contract-v2'else'document-v1'end;
 select * into f from public.sales_document_files where document_id=p_document for update;
 if(p_data-array['pdfSha','byteSize','renderer'])<>'{}'or jsonb_typeof(p_data->'pdfSha')is distinct from'string'or coalesce(p_data->>'pdfSha','')!~'^[a-f0-9]{64}$'or jsonb_typeof(p_data->'byteSize')is distinct from'number'or(p_data->>'byteSize')!~'^[0-9]{2,8}$'or(p_data->>'byteSize')::bigint not between 10 and 10000000 or p_data->>'renderer'is distinct from expected_renderer then raise sqlstate '22023';end if;
 if f.document_id is not null then
  if f.site_id<>p_site or f.snapshot_sha<>d.sha256 or f.pdf_sha<>p_data->>'pdfSha'or f.byte_size<>(p_data->>'byteSize')::bigint or f.renderer<>expected_renderer then raise sqlstate 'PT409';end if;
  if p_action='reserve'or f.state='verified'then return to_jsonb(f);end if;
  if p_revision is null or p_revision<>f.revision then raise sqlstate 'PT409';end if;
  update public.sales_document_files set state='verified',verified_at=clock_timestamp(),revision=revision+1 where document_id=p_document returning * into f;
 elsif p_action='reserve'and p_revision is null then
  insert into public.sales_document_files(document_id,site_id,snapshot_sha,object_key,pdf_sha,byte_size,renderer,created_by)values(p_document,p_site,d.sha256,'private-documents/'||encode(sha256(convert_to(p_site,'UTF8')),'hex')||'/'||p_document||'/'||(p_data->>'pdfSha')||'.pdf',p_data->>'pdfSha',(p_data->>'byteSize')::bigint,expected_renderer,p_actor)returning * into f;
 else raise sqlstate 'PT409';end if;
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,p_site,'document_file_'||p_action,jsonb_build_object('documentId',p_document,'pdfSha',f.pdf_sha,'byteSize',f.byte_size,'renderer',f.renderer));return to_jsonb(f);
end;$$;
revoke all on function public.sales_document_file_guard_v1(),public.sales_document_file_read_v1(uuid,text,uuid),public.sales_document_file_write_v1(uuid,text,uuid,text,jsonb,bigint)from public,anon,authenticated;
grant execute on function public.sales_document_file_guard_v1(),public.sales_document_file_read_v1(uuid,text,uuid),public.sales_document_file_write_v1(uuid,text,uuid,text,jsonb,bigint)to service_role;
commit;
