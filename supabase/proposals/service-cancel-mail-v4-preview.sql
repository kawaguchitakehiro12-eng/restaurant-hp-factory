-- Additive wrapper: bind newly queued cancellation receipts to their original contract/account.
-- Existing v2/v3 RPCs, business dates/conditions and historical outbox rows are unchanged.
begin;
create function public.sales_customer_cancel_v4(p_actor uuid,p_site text,p_action text,p_data jsonb,p_request uuid,p_revision bigint)
returns jsonb language plpgsql security invoker set search_path=''as $$declare result jsonb;c public.sales_contracts;changed integer;begin
 if p_action is distinct from'cancel'then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=p_site for update;
 if public.sales_authorize_v2(p_actor,p_site)<>'customer'then raise sqlstate '42501';end if;
 result:=public.sales_customer_command_v3(p_actor,p_site,p_action,p_data,p_request,p_revision);
 if result->'saved'is distinct from'true'::jsonb or result->>'requestId'is distinct from p_request::text then raise sqlstate 'PT409';end if;
 -- Replays, including historical v3 requests, retain exactly their previously stored event.
 if result->>'replayed'='true'then return result;end if;
 select * into c from public.sales_contracts where id=(p_data->>'contractId')::uuid and site_id=p_site;
 if not found or c.state<>'cancellation_requested'or c.end_kind<>'voluntary'or c.ended_on is null then raise sqlstate 'PT409';end if;
 update public.sales_mail_outbox set payload=payload||jsonb_build_object('contractId',c.id,'customerId',c.customer_id,'requestId',p_request,'testOnly',true)
 where site_id=p_site and kind='cancellation'and dedupe_key=p_request||':cancel'and state='pending'and not(payload?'contractId')and not(payload?'customerId');
 get diagnostics changed=row_count;if changed<>1 then raise sqlstate 'PT409';end if;
 return result;
end;$$;
revoke all on function public.sales_customer_cancel_v4(uuid,text,text,jsonb,uuid,bigint)from public,anon,authenticated;
grant execute on function public.sales_customer_cancel_v4(uuid,text,text,jsonb,uuid,bigint)to service_role;
commit;
