-- Preview only. Keep the historic global scope alongside one isolated verification scope.
begin;
alter table public.sales_contract_offers
 add column site_scope text references public.demo_sites(id)
 check(site_scope is null or site_scope='synthetic-stripe-notice-qa-20261207');
drop index public.sales_one_current_test_offer_v4;
create unique index sales_one_current_test_offer_v4
 on public.sales_contract_offers(test_only) where revoked_at is null and site_scope is null;
create unique index sales_one_current_scoped_test_offer_stage3
 on public.sales_contract_offers(site_scope) where revoked_at is null and site_scope is not null;

create or replace function public.sales_offer_guard_v4()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if tg_op='DELETE'then raise sqlstate '42501';end if;
 if old.revoked_at is not null or new.site_scope is distinct from old.site_scope or(new.id,new.version,new.test_only,new.price,new.terms,new.privacy,new.approved_by,new.approval_reason,new.approved_at)is distinct from(old.id,old.version,old.test_only,old.price,old.terms,old.privacy,old.approved_by,old.approval_reason,old.approved_at)or new.revoked_at is null then raise sqlstate '42501';end if;return new;
end;$$;

create or replace function public.sales_offer_create_v4(p_actor uuid,p_site text,p_offer uuid,p_version text,p_price jsonb,p_terms jsonb,p_privacy jsonb,p_reason text,p_request uuid,p_reauthenticated_at timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare prior public.sales_actions;h text;legal jsonb;result jsonb;begin
 perform public.sales_fresh_owner_v3(p_actor,p_site,p_reauthenticated_at,p_session);
 if p_offer is null or p_request is null or p_version is null or length(btrim(p_version))not between 1 and 100 or p_reason is null or length(btrim(p_reason))not between 1 and 2000 or jsonb_typeof(p_price)is distinct from'object'or(p_price-array['netYen','taxBps','taxYen','grossYen','version'])<>'{}'or p_price->'netYen'is distinct from'2980'::jsonb or p_price->'taxBps'is distinct from'1000'::jsonb or p_price->'taxYen'is distinct from'298'::jsonb or p_price->'grossYen'is distinct from'3278'::jsonb or jsonb_typeof(p_price->'version')is distinct from'string'or length(btrim(p_price->>'version'))not between 1 and 100 then raise sqlstate '22023';end if;
 foreach legal in array array[p_terms,p_privacy]loop
  if jsonb_typeof(legal)is distinct from'object'or(legal-array['version','text','sha256'])<>'{}'or jsonb_typeof(legal->'version')is distinct from'string'or length(btrim(legal->>'version'))not between 1 and 100 or jsonb_typeof(legal->'text')is distinct from'string'or length(btrim(legal->>'text'))=0 or octet_length(legal->>'text')>200000 or legal->>'sha256'is distinct from encode(sha256(convert_to(legal->>'text','UTF8')),'hex')then raise sqlstate '22023';end if;
 end loop;
 h:=encode(sha256(convert_to(jsonb_build_array('offer_v4',p_actor,p_site,p_offer,p_version,p_price,p_terms,p_privacy,p_reason)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended('saku:test-offer:v4',0));
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>p_site or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 update public.sales_contract_offers set revoked_at=clock_timestamp(),revocation_reason='Superseded by owner-approved test offer'where revoked_at is null and site_scope is not distinct from (case when p_site='synthetic-stripe-notice-qa-20261207' then p_site end);
 insert into public.sales_contract_offers(id,version,test_only,price,terms,privacy,approved_by,approval_reason,site_scope)values(p_offer,p_version,true,p_price,p_terms,p_privacy,p_actor,p_reason,case when p_site='synthetic-stripe-notice-qa-20261207' then p_site end);
 result:=jsonb_build_object('saved',true,'offerId',p_offer,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,'test_offer_approve_v4',p_reason,jsonb_build_object('offerId',p_offer));return result;
end;$$;

create or replace function public.sales_application_offer_v4(p_actor uuid,p_application uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare l public.sales_application_links;email text;begin
 email:=saku_ledger_private.application_email_v3(p_actor);
 select * into l from public.sales_application_links where id=p_application;
 if not found or l.recipient_email<>email or l.bound_customer_id is null or l.revoked_at is not null or l.consumed_at is not null or l.expires_at<=clock_timestamp()or public.sales_authorize_v2(p_actor,l.site_id)<>'customer'then raise sqlstate '42501';end if;
 return(select jsonb_build_object('id',id,'version',version,'price',price,'terms',terms,'privacy',privacy,'testOnly',true)from public.sales_contract_offers where revoked_at is null and site_scope is not distinct from (case when l.site_id='synthetic-stripe-notice-qa-20261207' then l.site_id end));
end;$$;

create or replace function public.sales_offer_read_v4(p_actor uuid,p_site text,p_offer uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 if p_offer is not null then return(select to_jsonb(o)from public.sales_contract_offers o where id=p_offer and site_scope is not distinct from (case when p_site='synthetic-stripe-notice-qa-20261207' then p_site end));end if;
 return coalesce((select jsonb_agg(x order by approved_at desc)from(select id,version,test_only,price,approved_at,revoked_at,approval_reason,revocation_reason from public.sales_contract_offers where site_scope is not distinct from (case when p_site='synthetic-stripe-notice-qa-20261207' then p_site end) order by approved_at desc limit 30)x),'[]');
end;$$;

create or replace function public.sales_offer_revoke_v4(p_actor uuid,p_site text,p_offer uuid,p_reason text,p_request uuid,p_reauthenticated_at timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare prior public.sales_actions;h text;result jsonb;begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 perform 1 from public.demo_sites where id=p_site for update;
 perform public.sales_fresh_owner_v3(p_actor,p_site,p_reauthenticated_at,p_session);
 if p_offer is null or p_request is null or p_reason is null or length(btrim(p_reason))not between 1 and 2000 then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('offer_revoke_v4',p_actor,p_site,p_offer,p_reason)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended('saku:test-offer:v4',0));
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>p_site or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 update public.sales_contract_offers set revoked_at=clock_timestamp(),revocation_reason=p_reason where id=p_offer and revoked_at is null and site_scope is not distinct from (case when p_site='synthetic-stripe-notice-qa-20261207' then p_site end);
 if not found then raise sqlstate 'PT409';end if;
 result:=jsonb_build_object('saved',true,'offerId',p_offer,'requestId',p_request,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,'test_offer_revoke_v4',p_reason,jsonb_build_object('offerId',p_offer));return result;
end;$$;

create or replace function public.sales_application_complete_v4(p_actor uuid,p_application uuid,p_setup uuid,p_offer uuid,p_draft_revision bigint,p_contract uuid,p_document jsonb,p_canonical text,p_hash text,p_request uuid)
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
 select * into o from public.sales_contract_offers where id=p_offer and revoked_at is null and test_only and site_scope is not distinct from (case when l.site_id='synthetic-stripe-notice-qa-20261207' then l.site_id end);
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

create or replace function public.sales_setup_reserve_v5(p_actor uuid,p_application uuid,p_setup uuid,p_offer uuid,p_revision bigint,p_declaration jsonb,p_request uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare l public.sales_application_links;s public.sales_setup_sessions;o public.sales_contract_offers;email text;field text;profile jsonb;expected jsonb;prior public.sales_actions;h text;frozen jsonb;result jsonb;accepted timestamptz:=clock_timestamp();begin
 email:=saku_ledger_private.application_email_v3(p_actor);
 select * into l from public.sales_application_links where id=p_application;
 if not found then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites where id=l.site_id for update;
 select * into l from public.sales_application_links where id=p_application for update;
 if l.recipient_email<>email or l.bound_customer_id is null or l.revoked_at is not null or l.consumed_at is not null or l.expires_at<=clock_timestamp()or public.sales_authorize_v2(p_actor,l.site_id)<>'customer'then raise sqlstate '42501';end if;
 if p_request is null or p_setup is null or p_offer is null or p_revision is null or p_declaration is null or jsonb_typeof(p_declaration)<>'object'or(p_declaration-array['signature','consents','context','reuseExistingCard'])<>'{}'then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('preconsent_v5',p_actor,p_application,p_setup,p_offer,p_revision,p_declaration)::text,'UTF8')),'hex');
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>l.site_id or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 if l.draft_revision<>p_revision then raise sqlstate 'PT409';end if;
 perform pg_advisory_xact_lock(hashtextextended(l.bound_customer_id,4));
 perform pg_advisory_xact_lock(hashtextextended('saku:test-offer:v4',0));
 select * into o from public.sales_contract_offers where id=p_offer and test_only and revoked_at is null and site_scope is not distinct from (case when l.site_id='synthetic-stripe-notice-qa-20261207' then l.site_id end);
 if not found then raise sqlstate 'PT409'using message='Offer changed';end if;
 profile:=l.draft;
 if profile->>'kind'not in('sole','corporation')or profile->>'email'is distinct from email then raise sqlstate '22023';end if;
 foreach field in array array['kind','representative','address','phone','invoiceName','storeName','storeAddress','storePhone','domain1','domain2','domain3']loop
  if jsonb_typeof(profile->field)is distinct from'string'or length(btrim(profile->>field))=0 then raise sqlstate '22023';end if;
 end loop;
 foreach field in array array['domain1','domain2','domain3','domain4','domain5']loop
  if coalesce(profile->>field,'')<>''and profile->>field!~'^(?!-)[a-z0-9-]{1,63}(?<!-)\.com$'then raise sqlstate '22023';end if;
 end loop;
 if(select count(*)<>count(distinct value)from jsonb_each_text(profile)where key in('domain1','domain2','domain3','domain4','domain5')and value<>'')then raise sqlstate '22023';end if;
 select jsonb_object_agg(k,true)into expected from unnest(array['monthly_price','no_initial_fee','no_proration','minimum_six_months','no_early_cancellation','minimum_total','automatic_renewal','automatic_card_payment','next_month_twentieth','arrears_policy','terms','privacy'])as k;
 if p_declaration->'consents'is distinct from expected or jsonb_typeof(p_declaration->'signature')is distinct from'object'or((p_declaration->'signature')-array['name','corporateAuthority'])<>'{}'or jsonb_typeof(p_declaration#>'{signature,name}')is distinct from'string'or length(btrim(p_declaration#>>'{signature,name}'))not between 1 and 200 or jsonb_typeof(p_declaration->'reuseExistingCard')is distinct from'boolean'or(profile->>'kind'='corporation'and(length(btrim(coalesce(profile->>'legalName','')))=0 or length(btrim(coalesce(profile->>'applicant','')))=0 or p_declaration#>'{signature,corporateAuthority}'is distinct from'true'::jsonb))then raise sqlstate '22023';end if;
 if profile->>'kind'='sole'and p_declaration#>'{signature,corporateAuthority}'is distinct from'null'::jsonb then raise sqlstate '22023';end if;
 if jsonb_typeof(p_declaration->'context')is distinct from'object'or((p_declaration->'context')-array['ip','userAgent'])<>'{}'or jsonb_typeof(p_declaration#>'{context,ip}')is distinct from'string'or position('/'in p_declaration#>>'{context,ip}')>0 or coalesce(p_declaration#>>'{context,ip}','')!~'[.:]'or jsonb_typeof(p_declaration#>'{context,userAgent}')is distinct from'string'or length(btrim(p_declaration#>>'{context,userAgent}'))not between 1 and 2048 or p_declaration#>>'{context,userAgent}'~E'[\r\n]'then raise sqlstate '22023';end if;
 perform(p_declaration#>>'{context,ip}')::inet;
 select * into s from public.sales_setup_sessions where application_id=l.id for update;
 if s.id is null then
  perform public.sales_setup_command_v4(p_actor,l.id,p_setup,'reserve','{}',NULL,gen_random_uuid());
  select * into s from public.sales_setup_sessions where id=p_setup;
 elsif s.id<>p_setup or s.actor_id<>p_actor or s.customer_id<>l.bound_customer_id then raise sqlstate '42501';end if;
 if s.state in('customer_processing','customer_unknown','setup_processing','setup_unknown')then raise sqlstate 'PT409'using message='Setup requires reconciliation';end if;
 if s.state in('created','verified')and p_declaration->'reuseExistingCard'<>'true'::jsonb then raise sqlstate '22023'using message='Explicit existing setup reuse required';end if;
 frozen:=jsonb_build_object('version',1,'testOnly',true,'applicationId',l.id,'setupSessionId',s.id,'offerId',o.id,'actorId',p_actor,'draftRevision',l.draft_revision,'profile',profile,'price',o.price,'termsHash',o.terms->>'sha256','privacyHash',o.privacy->>'sha256','signature',p_declaration->'signature','consents',expected,'context',p_declaration->'context','reuseExistingCard',p_declaration->'reuseExistingCard','acceptedAt',accepted);
 insert into public.sales_application_consents(id,application_id,setup_id,offer_id,actor_id,document,canonical,sha256,accepted_at)values(p_request,l.id,s.id,o.id,p_actor,frozen,frozen::text,encode(sha256(convert_to(frozen::text,'UTF8')),'hex'),accepted);
 result:=jsonb_build_object('saved',true,'replayed',false,'consentId',p_request,'session',to_jsonb(s));
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,l.site_id,h,result);
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,l.site_id,'application_preconsent_v5',jsonb_build_object('consentId',p_request,'setupSessionId',s.id,'offerId',o.id));return result;
end;$$;
commit;
