-- Additive Preview-only service finance. No provider calls or existing-data migration.
begin;
create index sales_contract_history_v3 on public.sales_contracts(site_id,created_at desc);
create table public.sales_refunds(
 id uuid primary key,invoice_id uuid not null references public.sales_invoices(id),payment_event_id uuid not null references public.sales_payment_events(id),
 actor_id uuid not null references public.service_staff(user_id),amount_yen bigint not null check(amount_yen>0),reason text not null check(length(trim(reason))between 1 and 2000),
 hash text not null,state text not null check(state in('requested','pending','succeeded','failed','unknown')),provider_ref text unique,credit_yen bigint not null default 0 check(credit_yen>=0),
 created_at timestamptz not null default clock_timestamp(),resolved_at timestamptz
);
create index sales_refunds_payment_v3 on public.sales_refunds(payment_event_id);
create table public.sales_documents(
 id uuid primary key default gen_random_uuid(),site_id text not null references public.demo_sites(id),contract_id uuid references public.sales_contracts(id),invoice_id uuid references public.sales_invoices(id),
 kind text not null check(kind in('contract_confirmation','invoice','receipt','refund','credit_note','invoice_cancellation')),
 source_id text not null,number text not null unique,document jsonb not null,canonical text not null,sha256 text not null,
 created_at timestamptz not null default clock_timestamp(),unique(kind,source_id),
 check(canonical=document::text and sha256=encode(sha256(convert_to(canonical,'UTF8')),'hex'))
);
create trigger sales_documents_immutable_v3 before update or delete on public.sales_documents for each row execute function public.sales_append_only_v2();
alter table public.sales_refunds enable row level security;
alter table public.sales_documents enable row level security;
revoke all on public.sales_refunds,public.sales_documents from public,anon,authenticated;
grant select,insert,update on public.sales_refunds to service_role;
grant select,insert on public.sales_documents to service_role;
alter table public.sales_payment_events drop constraint sales_payment_events_kind_check;
alter table public.sales_payment_events add constraint sales_payment_events_kind_check check(kind in('payment_succeeded','payment_failed','refund_succeeded','refund_pending','refund_failed','credit','invoice_void'));

create function saku_ledger_private.document_v3(p_site text,p_contract uuid,p_invoice uuid,p_kind text,p_source text,p_document jsonb)
returns uuid language plpgsql security invoker set search_path=''as $$declare result uuid;prior public.sales_documents;frozen jsonb;begin
 if jsonb_typeof(p_document)is distinct from'object'or octet_length(p_document::text)>500000 then raise sqlstate '22023';end if;
 select * into prior from public.sales_documents where kind=p_kind and source_id=p_source;
 if found then if prior.site_id is distinct from p_site or prior.contract_id is distinct from p_contract or prior.invoice_id is distinct from p_invoice or prior.document->'sourcePayload'is distinct from p_document then raise sqlstate 'PT409';end if;return prior.id;end if;
 frozen:=jsonb_build_object('version',1,'kind',p_kind,'sourcePayload',p_document,'issuedAt',clock_timestamp(),'storeName',(select store_name from public.demo_sites where id=p_site),'contractor',(select contractor from public.sales_contracts where id=p_contract),'issuer',jsonb_build_object('serviceName','SAKUPAGE','legalIdentityConfigured',false),'taxReviewRequired',true);
 insert into public.sales_documents(site_id,contract_id,invoice_id,kind,source_id,number,document,canonical,sha256)
 values(p_site,p_contract,p_invoice,p_kind,p_source,'SAKU-'||p_kind||'-'||p_source,frozen,frozen::text,encode(sha256(convert_to(frozen::text,'UTF8')),'hex'))returning id into result;return result;
end;$$;
create function public.sales_fresh_owner_v3(p_actor uuid,p_site text,p_reauthenticated_at timestamptz,p_session uuid)
returns void language plpgsql security invoker set search_path=''as $$begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 -- API pins this timestamp/session from signature-verified MFA claims; never from request JSON.
 if p_reauthenticated_at is null or p_session is null or p_reauthenticated_at>clock_timestamp()or p_reauthenticated_at<clock_timestamp()-interval'5 minutes'then raise sqlstate '42501'using message='Fresh owner TOTP required';end if;
end;$$;
create function public.sales_adjust_invoice_v3(p_actor uuid,p_site text,p_invoice uuid,p_kind text,p_amount bigint,p_reason text,p_request uuid,p_revision bigint,p_reauthenticated_at timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare i public.sales_invoices;a public.sales_actions;h text;amount bigint;e uuid:=gen_random_uuid();doc uuid;result jsonb;begin
 perform 1 from public.demo_sites where id=p_site for update;
 perform public.sales_fresh_owner_v3(p_actor,p_site,p_reauthenticated_at,p_session);
 if p_request is null or p_kind is null or p_kind not in('credit','void')or p_reason is null or length(trim(p_reason))not between 1 and 2000 then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array(p_actor,p_site,p_invoice,p_kind,p_amount,p_reason,p_revision)::text,'UTF8')),'hex');
 select * into a from public.sales_actions where id=p_request;
 if found then if a.hash<>h or a.actor_id<>p_actor or a.site_id<>p_site then raise sqlstate 'PT409';end if;return a.result||'{"replayed":true}'::jsonb;end if;
 select * into i from public.sales_invoices where id=p_invoice and site_id=p_site for update;
 if not found or p_revision is null or i.revision<>p_revision or i.state<>'issued'then raise sqlstate 'PT409';end if;
 if exists(select 1 from public.sales_payment_attempts where invoice_id=i.id and state in('pending','processing','unknown','requires_action'))or exists(select 1 from public.sales_refunds where invoice_id=i.id and state in('requested','pending','unknown'))then raise sqlstate 'PT409'using message='Reconcile in-flight funds first';end if;
 if p_kind='credit'then amount:=p_amount;if amount is null or amount<1 or amount>saku_ledger_private.sales_balance_v2(i.id)then raise sqlstate '22023';end if;
 else if i.paid_yen<>i.refunded_yen then raise sqlstate 'PT409'using message='Refund paid funds before cancellation';end if;amount:=(i.price->>'grossYen')::bigint-i.credited_yen;end if;
 insert into public.sales_payment_events(id,invoice_id,provider,event_id,object_ref,kind,amount_yen,payload_hash,reason)
 values(e,i.id,'internal',p_request::text,p_request::text,case when p_kind='void'then'invoice_void'else'credit'end,amount,h,p_reason);
 update public.sales_invoices set credited_yen=credited_yen+amount,state=case when p_kind='void'then'void'else state end,revision=revision+1 where id=i.id;
 doc:=saku_ledger_private.document_v3(p_site,i.contract_id,i.id,case when p_kind='void'then'invoice_cancellation'else'credit_note'end,p_request::text,jsonb_build_object('schema',1,'kind',p_kind,'invoiceId',i.id,'period',i.period,'originalPrice',i.price,'amountYen',amount,'reason',p_reason,'taxReviewRequired',true));
 result:=jsonb_build_object('saved',true,'requestId',p_request,'documentId',doc,'creditYen',amount,'replayed',false);
 insert into public.sales_actions values(p_request,p_actor,p_site,h,result,clock_timestamp());
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,'invoice_'||p_kind,p_reason,jsonb_build_object('requestId',p_request,'amountYen',amount,'sessionId',p_session));return result;
end;$$;

create function public.sales_request_refund_v3(p_actor uuid,p_site text,p_invoice uuid,p_payment uuid,p_amount bigint,p_reason text,p_request uuid,p_revision bigint,p_reauthenticated_at timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare i public.sales_invoices;payment public.sales_payment_events;r public.sales_refunds;h text;reserved bigint;begin
 perform 1 from public.demo_sites where id=p_site for update;perform public.sales_fresh_owner_v3(p_actor,p_site,p_reauthenticated_at,p_session);
 if p_request is null or p_amount is null or p_amount<1 or p_reason is null or length(trim(p_reason))not between 1 and 2000 then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array(p_actor,p_site,p_invoice,p_payment,p_amount,p_reason,p_revision)::text,'UTF8')),'hex');
 select * into r from public.sales_refunds where id=p_request;
 if found then if r.hash<>h or r.actor_id<>p_actor then raise sqlstate 'PT409';end if;return jsonb_build_object('requestId',r.id,'state',r.state,'replayed',true);end if;
 select * into i from public.sales_invoices where id=p_invoice and site_id=p_site for update;
 if not found or p_revision is null or i.revision<>p_revision then raise sqlstate 'PT409';end if;
 select * into payment from public.sales_payment_events where id=p_payment and invoice_id=i.id and provider='stripe_test'and kind='payment_succeeded';
 if not found then raise sqlstate '42501';end if;
 if exists(select 1 from public.sales_payment_attempts where invoice_id=i.id and state in('pending','processing','unknown','requires_action'))then raise sqlstate 'PT409';end if;
 select coalesce(sum(amount_yen),0)into reserved from public.sales_refunds where payment_event_id=payment.id and state in('requested','pending','unknown','succeeded');
 if reserved+p_amount>payment.amount_yen or p_amount>i.paid_yen-i.refunded_yen then raise sqlstate 'PT409';end if;
 insert into public.sales_refunds(id,invoice_id,payment_event_id,actor_id,amount_yen,reason,hash,state)values(p_request,i.id,payment.id,p_actor,p_amount,p_reason,h,'requested');
 update public.sales_invoices set revision=revision+1 where id=i.id;
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,'refund_request',p_reason,jsonb_build_object('requestId',p_request,'amountYen',p_amount,'sessionId',p_session));
 return jsonb_build_object('requestId',p_request,'state','requested','providerDispatchEnabled',false,'replayed',false);
end;$$;

-- Internal verified Stripe TEST result only. Never route raw customer JSON to this RPC.
create function public.sales_refund_result_v3(p_request uuid,p_event text,p_ref text,p_state text,p_amount bigint,p_currency text)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare r public.sales_refunds;i public.sales_invoices;prior public.sales_payment_events;h text;credit bigint;overpayment bigint;doc uuid;begin
 if p_event is null or p_event!~'^evt_[A-Za-z0-9]+$'or p_ref is null or p_ref!~'^re_[A-Za-z0-9]+$'or p_state is null or p_state not in('pending','succeeded','failed')or p_currency is distinct from'jpy'then raise sqlstate '22023';end if;
 select * into r from public.sales_refunds where id=p_request;if not found then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites where id=(select site_id from public.sales_invoices where id=r.invoice_id)for update;
 select * into i from public.sales_invoices where id=r.invoice_id for update;
 select * into r from public.sales_refunds where id=p_request for update;
 if p_amount is null or p_amount<>r.amount_yen or(r.provider_ref is not null and r.provider_ref<>p_ref)then raise sqlstate 'PT409';end if;
 h:=encode(sha256(convert_to(jsonb_build_array(p_request,p_event,p_ref,p_state,p_amount,p_currency)::text,'UTF8')),'hex');
 select * into prior from public.sales_payment_events where provider='stripe_test'and event_id=p_event;
 if found then if prior.payload_hash<>h then raise sqlstate 'PT409';end if;return jsonb_build_object('replayed',true);end if;
 if p_state='succeeded'and exists(select 1 from public.sales_payment_events where provider='stripe_test'and object_ref=p_ref and kind='refund_succeeded')then return jsonb_build_object('replayed',true);end if;
 insert into public.sales_payment_events(id,invoice_id,provider,event_id,object_ref,kind,amount_yen,payload_hash,reason)values(gen_random_uuid(),i.id,'stripe_test',p_event,p_ref,'refund_'||p_state,p_amount,h,r.reason);
 if r.state='succeeded'then return jsonb_build_object('replayed',true);end if;
 if p_state='succeeded'then
  if i.refunded_yen+p_amount>i.paid_yen then raise sqlstate 'PT409';end if;
  -- Consume existing overpayment first; never apply the same debt reduction twice.
  overpayment:=greatest(0,i.paid_yen-i.refunded_yen-case when i.state='void'then 0 else(i.price->>'grossYen')::bigint-i.credited_yen end);
  credit:=greatest(0,p_amount-overpayment);
  if i.credited_yen+credit>(i.price->>'grossYen')::bigint then raise sqlstate 'PT409';end if;
  insert into public.sales_payment_events(id,invoice_id,provider,event_id,object_ref,kind,amount_yen,payload_hash,reason)values(gen_random_uuid(),i.id,'internal',p_request||':refund_credit',p_request::text,'credit',credit,h,r.reason);
  update public.sales_invoices set refunded_yen=refunded_yen+p_amount,credited_yen=credited_yen+credit,revision=revision+1 where id=i.id;
  update public.sales_refunds set state='succeeded',provider_ref=p_ref,credit_yen=credit,resolved_at=clock_timestamp()where id=r.id;
  doc:=saku_ledger_private.document_v3(i.site_id,i.contract_id,i.id,'refund',r.id::text,jsonb_build_object('schema',1,'kind','refund','invoiceId',i.id,'period',i.period,'originalPrice',i.price,'amountYen',p_amount,'additionalCreditYen',credit,'existingCreditAppliedYen',p_amount-credit,'reason',r.reason,'taxReviewRequired',true));
  insert into public.sales_mail_outbox(site_id,kind,dedupe_key,payload)values(i.site_id,'refund',r.id||':refund',jsonb_build_object('invoiceId',i.id,'amountYen',p_amount,'documentId',doc));
 else update public.sales_refunds set state=case when p_state='pending'then'pending'else'failed'end,provider_ref=p_ref,resolved_at=case when p_state='failed'then clock_timestamp()else null end where id=r.id;end if;
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(r.actor_id,i.site_id,'refund_'||p_state,r.reason,jsonb_build_object('requestId',r.id,'amountYen',p_amount));
 return jsonb_build_object('saved',true,'replayed',false);
end;$$;

create function public.sales_document_get_v3(p_actor uuid,p_site text,p_document uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare doc public.sales_documents;begin
 perform public.sales_authorize_v2(p_actor,p_site);select * into doc from public.sales_documents where id=p_document and site_id=p_site;
 if not found then raise sqlstate '42501';end if;return to_jsonb(doc);
end;$$;
create function public.sales_document_capture_v3()returns trigger language plpgsql security invoker set search_path=''as $$declare i public.sales_invoices;c public.sales_contracts;begin
 if tg_table_name='sales_invoices'then
  perform saku_ledger_private.document_v3(new.site_id,new.contract_id,new.id,'invoice',new.id::text,jsonb_build_object('invoiceId',new.id,'period',new.period,'price',new.price,'dueOn',new.due_on));
 elsif tg_table_name='sales_contract_evidence'then
  select * into c from public.sales_contracts where id=new.contract_id;
  perform saku_ledger_private.document_v3(c.site_id,c.id,NULL,'contract_confirmation',new.id::text,new.document);
 elsif new.kind='payment_succeeded'then
  select * into i from public.sales_invoices where id=new.invoice_id;
  perform saku_ledger_private.document_v3(i.site_id,i.contract_id,i.id,'receipt',new.id::text,jsonb_build_object('invoiceId',i.id,'period',i.period,'price',i.price,'amountYen',new.amount_yen,'paymentEventId',new.id));
 end if;return new;
end;$$;
create trigger sales_invoice_document_v3 after insert on public.sales_invoices for each row execute function public.sales_document_capture_v3();
create trigger sales_receipt_document_v3 after insert on public.sales_payment_events for each row execute function public.sales_document_capture_v3();
create trigger sales_confirmation_document_v3 after insert on public.sales_contract_evidence for each row execute function public.sales_document_capture_v3();
revoke all on function public.sales_document_capture_v3()from public,anon,authenticated;
grant execute on function public.sales_document_capture_v3()to service_role;
revoke all on function saku_ledger_private.document_v3(text,uuid,uuid,text,text,jsonb),public.sales_fresh_owner_v3(uuid,text,timestamptz,uuid),public.sales_adjust_invoice_v3(uuid,text,uuid,text,bigint,text,uuid,bigint,timestamptz,uuid),public.sales_request_refund_v3(uuid,text,uuid,uuid,bigint,text,uuid,bigint,timestamptz,uuid),public.sales_refund_result_v3(uuid,text,text,text,bigint,text),public.sales_document_get_v3(uuid,text,uuid)from public,anon,authenticated;
grant execute on function saku_ledger_private.document_v3(text,uuid,uuid,text,text,jsonb),public.sales_fresh_owner_v3(uuid,text,timestamptz,uuid),public.sales_adjust_invoice_v3(uuid,text,uuid,text,bigint,text,uuid,bigint,timestamptz,uuid),public.sales_request_refund_v3(uuid,text,uuid,uuid,bigint,text,uuid,bigint,timestamptz,uuid),public.sales_refund_result_v3(uuid,text,text,text,bigint,text),public.sales_document_get_v3(uuid,text,uuid)to service_role;
commit;
