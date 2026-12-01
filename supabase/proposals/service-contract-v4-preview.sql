-- Atomic native TEST contract completion. Preserves old contracts/RPCs and all HP content.
begin;
create function public.sales_application_complete_v4(p_actor uuid,p_application uuid,p_setup uuid,p_offer uuid,p_draft_revision bigint,p_contract uuid,p_document jsonb,p_canonical text,p_hash text,p_request uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare l public.sales_application_links;s public.sales_setup_sessions;o public.sales_contract_offers;site public.demo_sites;prior public.sales_actions;h text;result jsonb;email text;field text;profile jsonb;card_proof jsonb;accepted timestamptz;today date:=(clock_timestamp()at time zone'Asia/Tokyo')::date;begin
 email:=saku_ledger_private.application_email_v3(p_actor);
 select * into l from public.sales_application_links where id=p_application;
 if not found then raise sqlstate '42501';end if;
 select * into site from public.demo_sites where id=l.site_id for update;
 select * into l from public.sales_application_links where id=p_application for update;
 if l.recipient_email<>email or l.bound_customer_id is null or site.customer_id is distinct from l.bound_customer_id or public.sales_authorize_v2(p_actor,l.site_id)<>'customer'then raise sqlstate '42501';end if;
 if p_request is null or p_contract is null or p_setup is null or p_offer is null or p_draft_revision is null or p_document is null or jsonb_typeof(p_document)<>'object'or p_canonical is null or octet_length(p_canonical)>450000 or p_canonical::jsonb is distinct from p_document or p_hash is distinct from encode(sha256(convert_to(p_canonical,'UTF8')),'hex')then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('application_complete_v4',p_actor,p_application,p_setup,p_offer,p_draft_revision,p_contract,p_hash)::text,'UTF8')),'hex');
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>l.site_id or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 if l.revoked_at is not null or l.consumed_at is not null or l.expires_at<=clock_timestamp()or l.draft_revision<>p_draft_revision then raise sqlstate 'PT409';end if;
 select * into s from public.sales_setup_sessions where id=p_setup and application_id=l.id for update;
 if not found or s.actor_id<>p_actor or s.site_id<>site.id or s.customer_id<>l.bound_customer_id or s.state<>'verified'then raise sqlstate 'PT409'using message='Verified setup required';end if;
 -- Serialize against offer replacement so the exact version consented to remains current at completion.
 perform pg_advisory_xact_lock(hashtextextended('saku:test-offer:v4',0));
 select * into o from public.sales_contract_offers where id=p_offer and revoked_at is null and test_only;
 if not found then raise sqlstate 'PT409'using message='Offer changed';end if;
 if exists(select 1 from public.sales_contracts where site_id=site.id and state in('pending','active','cancellation_requested'))or exists(select 1 from public.sales_invoices where site_id=site.id and saku_ledger_private.sales_balance_v2(id)>0)then raise sqlstate 'PT409'using message='Current contract or past debt';end if;
 profile:=p_document->'contractor';card_proof:=p_document#>'{verification,card}';
 if p_document->'version'is distinct from'2'::jsonb or p_document->>'mode'is distinct from'stripe_test'or p_document->>'contractId'is distinct from p_contract::text or p_document->>'hpId'is distinct from site.id or p_document->>'customerAccountId'is distinct from l.bound_customer_id or p_document->'price'is distinct from o.price or p_document->'terms'is distinct from o.terms or p_document->'privacy'is distinct from o.privacy or profile is distinct from l.draft or profile->>'email'is distinct from email or profile->>'kind'not in('sole','corporation')then raise sqlstate '22023';end if;
 foreach field in array array['kind','representative','address','phone','invoiceName','storeName','storeAddress','storePhone','domain1','domain2','domain3']loop
  if jsonb_typeof(profile->field)is distinct from'string'or length(btrim(profile->>field))=0 then raise sqlstate '22023';end if;
 end loop;
 if jsonb_typeof(p_document#>'{signature,name}')is distinct from'string'or length(btrim(p_document#>>'{signature,name}'))not between 1 and 200 or(profile->>'kind'='corporation'and(length(btrim(coalesce(profile->>'legalName','')))=0 or length(btrim(coalesce(profile->>'applicant','')))=0 or p_document#>'{signature,corporateAuthority}'is distinct from'true'::jsonb))then raise sqlstate '22023';end if;
 foreach field in array array['domain1','domain2','domain3','domain4','domain5']loop
  if coalesce(profile->>field,'')<>''and profile->>field!~'^(?!-)[a-z0-9-]{1,63}(?<!-)\.com$'then raise sqlstate '22023';end if;
 end loop;
 if(select count(*)<>count(distinct value)from jsonb_each_text(profile)where key in('domain1','domain2','domain3','domain4','domain5')and value<>'')then raise sqlstate '22023';end if;
 if jsonb_typeof(p_document->'consents')is distinct from'object'or(p_document->'consents')-array['monthly_price','no_initial_fee','no_proration','minimum_six_months','no_early_cancellation','minimum_total','automatic_renewal','automatic_card_payment','next_month_twentieth','arrears_policy','terms','privacy']<>'{}'then raise sqlstate '22023';end if;
 foreach field in array array['monthly_price','no_initial_fee','no_proration','minimum_six_months','no_early_cancellation','minimum_total','automatic_renewal','automatic_card_payment','next_month_twentieth','arrears_policy','terms','privacy']loop
  if p_document#>array['consents',field]is distinct from'true'::jsonb then raise sqlstate '22023';end if;
 end loop;
 if card_proof->>'provider'is distinct from'stripe_test'or card_proof->'livemode'is distinct from'false'::jsonb or card_proof->>'setupId'is distinct from s.setup_ref or card_proof->>'methodId'is distinct from s.method_ref or card_proof->>'customerId'is distinct from s.customer_ref or card_proof->>'hpId'is distinct from site.id or(card_proof->>'verifiedAt')::timestamptz is distinct from s.verified_at or p_document#>>'{verification,email,authUserId}'is distinct from p_actor::text or p_document#>>'{verification,email,email}'is distinct from email then raise sqlstate '22023';end if;
 accepted:=(p_document->>'acceptedAt')::timestamptz;
 if accepted is null or accepted>clock_timestamp()or accepted<clock_timestamp()-interval'5 minutes'or accepted<s.verified_at or coalesce(p_document#>>'{context,ip}','')=''or coalesce(p_document#>>'{context,userAgent}','')=''then raise sqlstate '22023';end if;
 insert into public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)
 values(p_contract,site.id,l.bound_customer_id,'active',today,o.price,profile,o.terms,o.privacy,s.setup_ref,s.verified_at,(p_document#>>'{verification,email,confirmedAt}')::timestamptz,l.issued_by);
 perform public.sales_bind_verified_card_v3(p_actor,p_contract,1,s.setup_ref,s.method_ref,s.customer_ref,s.card,gen_random_uuid(),'stripe_test');
 insert into public.sales_contract_evidence(id,contract_id,actor_id,document,sha256)values(gen_random_uuid(),p_contract,p_actor,p_document,p_hash);
 update public.sales_application_links set consumed_at=clock_timestamp()where id=l.id;
 update public.demo_shares set is_active=false,updated_at=clock_timestamp()where demo_site_id=site.id and is_active;
 update public.demo_sites set site_contract_status='contracted',publish_status='draft',store_name=profile->>'storeName',contract_start_date=today,minimum_term_end_date=(date_trunc('month',today)+interval'6 months -1 day')::date,last_updated_at=today where id=site.id;
 insert into public.sales_mail_outbox(site_id,kind,dedupe_key,payload)values(site.id,'contract_confirmed',p_contract||':confirmed',jsonb_build_object('contractId',p_contract,'testOnly',true));
 result:=jsonb_build_object('saved',true,'requestId',p_request,'contractId',p_contract,'siteId',site.id,'applicationId',l.id,'contractEstablished',true,'testOnly',true,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,site.id,h,result);
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,site.id,'test_contract_complete_v4',jsonb_build_object('contractId',p_contract,'applicationId',l.id,'offerId',o.id,'setupSessionId',s.id));return result;
end;$$;
create function public.sales_application_context_v4(p_actor uuid,p_hash text,p_request uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare l public.sales_application_links;email text;prior public.sales_actions;begin
 email:=saku_ledger_private.application_email_v3(p_actor);
 if p_hash is null or p_hash!~'^[a-f0-9]{64}$'then raise sqlstate '42501';end if;
 select * into l from public.sales_application_links where token_hash=p_hash;
 if not found or l.recipient_email<>email or l.bound_customer_id is null or public.sales_authorize_v2(p_actor,l.site_id)<>'customer'then raise sqlstate '42501';end if;
 if p_request is not null then
  select * into prior from public.sales_actions where id=p_request and actor_id=p_actor and site_id=l.site_id and result->>'applicationId'=l.id::text and result->'contractEstablished'='true'::jsonb;
  if found then return jsonb_build_object('completed',prior.result||'{"replayed":true}');end if;
 end if;
 if l.revoked_at is not null or l.consumed_at is not null or l.expires_at<=clock_timestamp()then raise sqlstate '42501';end if;
 return jsonb_build_object('applicationId',l.id,'siteId',l.site_id,'customerAccountId',l.bound_customer_id,'draft',l.draft,'draftRevision',l.draft_revision,'email',email,'offer',public.sales_application_offer_v4(p_actor,l.id),'setup',(select to_jsonb(s)-'customer_key'-'setup_key'from public.sales_setup_sessions s where s.application_id=l.id and s.actor_id=p_actor and s.customer_id=l.bound_customer_id));
end;$$;
revoke all on function public.sales_application_complete_v4(uuid,uuid,uuid,uuid,bigint,uuid,jsonb,text,text,uuid)from public,anon,authenticated;
grant execute on function public.sales_application_complete_v4(uuid,uuid,uuid,uuid,bigint,uuid,jsonb,text,text,uuid)to service_role;
revoke all on function public.sales_application_context_v4(uuid,text,uuid)from public,anon,authenticated;
grant execute on function public.sales_application_context_v4(uuid,text,uuid)to service_role;
commit;
