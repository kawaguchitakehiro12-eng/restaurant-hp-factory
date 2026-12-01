-- Immutable pre-card consent, independent of final contract evidence. TEST Preview only.
begin;
create table public.sales_application_consents(
 id uuid primary key,application_id uuid not null references public.sales_application_links(id),setup_id uuid not null references public.sales_setup_sessions(id),
 offer_id uuid not null references public.sales_contract_offers(id),actor_id uuid not null,document jsonb not null,canonical text not null,sha256 text not null,
 accepted_at timestamptz not null default clock_timestamp(),check(canonical=document::text and sha256=encode(sha256(convert_to(canonical,'UTF8')),'hex'))
);
create index sales_preconsent_latest_v5 on public.sales_application_consents(application_id,accepted_at desc,id desc);
alter table public.sales_application_consents enable row level security;
revoke all on public.sales_application_consents from public,anon,authenticated;
grant select,insert on public.sales_application_consents to service_role;
create trigger sales_preconsent_immutable_v5 before update or delete on public.sales_application_consents for each row execute function public.sales_append_only_v2();
create function public.sales_setup_reserve_v5(p_actor uuid,p_application uuid,p_setup uuid,p_offer uuid,p_revision bigint,p_declaration jsonb,p_request uuid)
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
 select * into o from public.sales_contract_offers where id=p_offer and test_only and revoked_at is null;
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
create function public.sales_application_complete_v5(p_actor uuid,p_application uuid,p_setup uuid,p_offer uuid,p_draft_revision bigint,p_contract uuid,p_document jsonb,p_canonical text,p_hash text,p_request uuid,p_consent uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare c public.sales_application_consents;s public.sales_setup_sessions;begin
 select * into c from public.sales_application_consents where id=p_consent and application_id=p_application and setup_id=p_setup and offer_id=p_offer and actor_id=p_actor;
 if not found then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites d join public.sales_application_links l on l.site_id=d.id where l.id=p_application for update of d;
 select * into s from public.sales_setup_sessions where id=p_setup;
 if c.document->>'draftRevision'is distinct from p_draft_revision::text or c.document->'profile'is distinct from p_document->'contractor'or c.document->'price'is distinct from p_document->'price'or c.document->'signature'is distinct from p_document->'signature'or c.document->'consents'is distinct from p_document->'consents'or c.document->>'termsHash'is distinct from p_document#>>'{terms,sha256}'or c.document->>'privacyHash'is distinct from p_document#>>'{privacy,sha256}'or(p_document->>'acceptedAt')::timestamptz<c.accepted_at or(s.verified_at<c.accepted_at and c.document->'reuseExistingCard'<>'true'::jsonb)then raise sqlstate '22023';end if;
 return public.sales_application_complete_v4(p_actor,p_application,p_setup,p_offer,p_draft_revision,p_contract,p_document,p_canonical,p_hash,p_request);
end;$$;
create function public.sales_application_context_v5(p_actor uuid,p_hash text,p_request uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare context jsonb;begin
 context:=public.sales_application_context_v4(p_actor,p_hash,p_request);
 if context?'completed'then return context;end if;
 return context||jsonb_build_object('consent',(select jsonb_build_object('id',id,'document',document,'acceptedAt',accepted_at,'sha256',sha256)from public.sales_application_consents where application_id=(context->>'applicationId')::uuid and actor_id=p_actor and setup_id=(context#>>'{setup,id}')::uuid order by accepted_at desc,id desc limit 1));
end;$$;
revoke all on function public.sales_setup_reserve_v5(uuid,uuid,uuid,uuid,bigint,jsonb,uuid),public.sales_application_complete_v5(uuid,uuid,uuid,uuid,bigint,uuid,jsonb,text,text,uuid,uuid),public.sales_application_context_v5(uuid,text,uuid)from public,anon,authenticated;
grant execute on function public.sales_setup_reserve_v5(uuid,uuid,uuid,uuid,bigint,jsonb,uuid),public.sales_application_complete_v5(uuid,uuid,uuid,uuid,bigint,uuid,jsonb,text,text,uuid,uuid),public.sales_application_context_v5(uuid,text,uuid)to service_role;
commit;
