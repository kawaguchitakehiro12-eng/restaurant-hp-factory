-- Preview-only per-contract completed-month invoicing; no Stripe dispatch or commercial PDF activation.
begin;
create function public.sales_issue_period_v4(p_actor uuid,p_site text,p_contract uuid,p_period date,p_revision bigint,p_invoice uuid,p_request uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare c public.sales_contracts;i public.sales_invoices;prior public.sales_actions;h text;result jsonb;document_id uuid;created boolean:=false;today date:=(clock_timestamp()at time zone'Asia/Tokyo')::date;begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 if p_contract is null or p_period is null or p_revision is null or p_revision<1 or p_invoice is null or p_request is null then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=p_site for update;perform public.sales_authorize_v2(p_actor,p_site,true);
 h:=encode(sha256(convert_to(jsonb_build_array('issue_period_v4',p_actor,p_site,p_contract,p_period,p_revision,p_invoice)::text,'UTF8')),'hex');select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>p_site or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 select * into c from public.sales_contracts where id=p_contract and site_id=p_site for update;
 if not found then raise sqlstate '42501';end if;
 if c.revision<>p_revision or c.state not in('active','cancellation_requested','ended')or c.start_on is null or p_period<>date_trunc('month',p_period)::date or p_period<date_trunc('month',c.start_on)::date or p_period>=date_trunc('month',today)::date or(c.ended_on is not null and p_period>date_trunc('month',c.ended_on)::date)then raise sqlstate 'PT409';end if;
 select * into i from public.sales_invoices where site_id=p_site and period=p_period for update;
 if found then
  if i.contract_id<>c.id or i.price is distinct from c.price or i.state<>'issued'then raise sqlstate 'PT409';end if;
 else
  insert into public.sales_invoices(id,contract_id,site_id,period,price,due_on)values(p_invoice,c.id,p_site,p_period,c.price,(p_period+interval'1 month 19 days')::date)returning * into i;created:=true;
 end if;
 -- Freeze only the original invoice fields; later payment/credit changes must not rewrite this document.
 document_id:=saku_ledger_private.document_v3(p_site,c.id,i.id,'invoice',i.id::text,jsonb_build_object('invoiceId',i.id,'period',i.period,'price',i.price,'dueOn',i.due_on));
 result:=jsonb_build_object('saved',true,'requestId',p_request,'invoiceId',i.id,'documentId',document_id,'created',created,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 if created then insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,p_site,'period_invoice',jsonb_build_object('invoiceId',i.id,'contractId',c.id,'period',i.period,'requestId',p_request));end if;return result;
end;$$;
revoke all on function public.sales_issue_period_v4(uuid,text,uuid,date,bigint,uuid,uuid)from public,anon,authenticated;
grant execute on function public.sales_issue_period_v4(uuid,text,uuid,date,bigint,uuid,uuid)to service_role;
commit;
