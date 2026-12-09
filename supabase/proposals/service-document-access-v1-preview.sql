-- Apply after the existing document archive metadata proposal.
begin;
create or replace function public.sales_document_get_v3(p_actor uuid,p_site text,p_document uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare doc public.sales_documents; role text;begin
 role:=public.sales_authorize_v2(p_actor,p_site);select * into doc from public.sales_documents where id=p_document and site_id=p_site;
 if not found or (role='customer' and not exists(select 1 from public.sales_contracts c join public.customers a on a.id=c.customer_id where c.id=doc.contract_id and c.site_id=p_site and a.auth_user_id=p_actor)) then raise sqlstate '42501';end if;return to_jsonb(doc);
end;$$;
create or replace function public.sales_document_list_v3(p_actor uuid,p_site text,p_limit integer default 20,p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare rows jsonb;last_row jsonb;role text;begin
 role:=public.sales_authorize_v2(p_actor,p_site);
 if p_limit is null or p_limit<1 or p_limit>50 or(p_before is null)<>(p_before_id is null)then raise sqlstate '22023';end if;
 select coalesce(jsonb_agg(x),'[]')into rows from(select id,kind,number,created_at,sha256 from public.sales_documents d where site_id=p_site and (role<>'customer' or exists(select 1 from public.sales_contracts c join public.customers a on a.id=c.customer_id where c.id=d.contract_id and c.site_id=p_site and a.auth_user_id=p_actor)) and(p_before is null or(created_at,id)<(p_before,p_before_id))order by created_at desc,id desc limit p_limit+1)x;
 if jsonb_array_length(rows)>p_limit then last_row:=rows->(p_limit-1);end if;
 return jsonb_build_object('documents',(select coalesce(jsonb_agg(value order by ordinal),'[]')from jsonb_array_elements(rows)with ordinality as a(value,ordinal)where ordinal<=p_limit),'next',case when last_row is not null then jsonb_build_object('before',last_row->>'created_at','id',last_row->>'id')else null end);
end;$$;
create or replace function public.sales_document_file_read_v1(p_actor uuid,p_site text,p_document uuid)returns jsonb language plpgsql security invoker set search_path=''as $$begin
 perform public.sales_document_get_v3(p_actor,p_site,p_document);
 if not exists(select 1 from public.sales_documents where id=p_document and site_id=p_site)then raise sqlstate '42501';end if;
 return(select to_jsonb(f)from public.sales_document_files f where document_id=p_document and site_id=p_site);
end;$$;
create or replace function public.sales_document_file_write_v1(p_actor uuid,p_site text,p_document uuid,p_action text,p_data jsonb,p_revision bigint default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare d public.sales_documents;f public.sales_document_files;expected_renderer text;begin
 perform public.sales_authorize_v2(p_actor,p_site);
 if p_action is null or p_action not in('reserve','verify')or p_data is null or jsonb_typeof(p_data)<>'object'then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=p_site for update;perform public.sales_document_get_v3(p_actor,p_site,p_document);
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
commit;
