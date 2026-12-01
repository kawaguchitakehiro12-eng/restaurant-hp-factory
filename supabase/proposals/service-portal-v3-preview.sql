-- Additive canonical customer portal and lightweight document list; Preview only.
begin;
create function public.sales_document_list_v3(p_actor uuid,p_site text,p_limit integer default 20,p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare rows jsonb;last_row jsonb;begin
 perform public.sales_authorize_v2(p_actor,p_site);
 if p_limit is null or p_limit<1 or p_limit>50 or(p_before is null)<>(p_before_id is null)then raise sqlstate '22023';end if;
 select coalesce(jsonb_agg(x),'[]')into rows from(select id,kind,number,created_at,sha256 from public.sales_documents where site_id=p_site and(p_before is null or(created_at,id)<(p_before,p_before_id))order by created_at desc,id desc limit p_limit+1)x;
 if jsonb_array_length(rows)>p_limit then last_row:=rows->(p_limit-1);end if;
 return jsonb_build_object('documents',(select coalesce(jsonb_agg(value order by ordinal),'[]')from jsonb_array_elements(rows)with ordinality as a(value,ordinal)where ordinal<=p_limit),'next',case when last_row is not null then jsonb_build_object('before',last_row->>'created_at','id',last_row->>'id')else null end);
end;$$;
create function public.sales_customer_command_v3(p_actor uuid,p_site text,p_action text,p_data jsonb,p_request uuid,p_revision bigint)
returns jsonb language plpgsql security invoker set search_path=''as $$declare result jsonb;reason text;c public.sales_contracts;prior public.sales_actions;h text;today date:=(clock_timestamp()at time zone'Asia/Tokyo')::date;begin
 if public.sales_authorize_v2(p_actor,p_site)<>'customer'or p_action is null or p_action not in('cancel','withdraw','reminder','reminder_off')then raise sqlstate '42501';end if;
 if p_request is null or p_data is null or jsonb_typeof(p_data)<>'object'or(p_data-array['reason','contractId'])<>'{}'or(p_data?'reason'and jsonb_typeof(p_data->'reason')<>'string')or coalesce(p_data->>'contractId','')!~'^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'then raise sqlstate '22023';end if;
 reason:=btrim(coalesce(p_data->>'reason',''));if length(reason)>2000 then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=p_site for update;
 if public.sales_authorize_v2(p_actor,p_site)<>'customer'then raise sqlstate '42501';end if;
 h:=encode(sha256(convert_to(jsonb_build_array(p_actor,p_site,p_action,p_data,p_revision)::text,'UTF8')),'hex');
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>p_site or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 select * into c from public.sales_contracts where site_id=p_site order by created_at desc limit 1 for update;
 -- A revision can restart at1 on re-contract; pin both contract ID and revision.
 if c.id is null or c.id::text<>p_data->>'contractId'or c.revision is distinct from p_revision then raise sqlstate 'PT409'using message='Contract identity/revision changed';end if;
 if p_action<>'reminder_off'then
  result:=public.sales_ledger_command_v2(p_actor,p_site,p_action,p_data,p_request,p_revision);
  if reason<>''and result->>'replayed'='false'then insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,p_action||'_reason',reason,jsonb_build_object('requestId',p_request));end if;
  return result;
 end if;
 if c.state<>'active'or c.ended_on is not null or today>=(date_trunc('month',c.start_on)+interval'6 months')::date then raise sqlstate 'PT409';end if;
 update public.sales_contracts set reminder_on=null,revision=revision+1 where id=c.id;
 result:=jsonb_build_object('saved',true,'requestId',p_request,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,'reminder_off',reason,jsonb_build_object('requestId',p_request));return result;
end;$$;
revoke all on function public.sales_document_list_v3(uuid,text,integer,timestamptz,uuid),public.sales_customer_command_v3(uuid,text,text,jsonb,uuid,bigint)from public,anon,authenticated;
grant execute on function public.sales_document_list_v3(uuid,text,integer,timestamptz,uuid),public.sales_customer_command_v3(uuid,text,text,jsonb,uuid,bigint)to service_role;
commit;
