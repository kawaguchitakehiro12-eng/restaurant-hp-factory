-- APPROVED A: fresh Preview mesexqltlpybptifwsox only. No owner bootstrap or provider calls.
begin;
create schema saku_ledger_private;
revoke all on schema saku_ledger_private from public,anon,authenticated;
grant usage on schema saku_ledger_private to service_role;
create table public.service_staff(user_id uuid primary key references auth.users(id),role text not null check(role in('owner','staff')),active boolean not null default true);
create unique index service_one_active_owner on public.service_staff(role) where role='owner' and active;
alter table public.demo_sites add column current_staff_id uuid references public.service_staff(user_id);
alter table public.customers add column contractor_profile jsonb not null default '{}' check(jsonb_typeof(contractor_profile)='object');
create table public.sales_contracts(
 id uuid primary key,site_id text not null references public.demo_sites(id),customer_id text not null references public.customers(id),
 state text not null check(state in('pending','active','cancellation_requested','ended','cancelled')),
 start_on date,ended_on date,end_kind text check(end_kind in('voluntary','forced','exceptional')),
 price jsonb not null,contractor jsonb not null,terms jsonb not null,privacy jsonb not null,
 setup_ref text unique,setup_verified_at timestamptz,email_verified_at timestamptz,method_ref text,method_revision bigint not null default 1,acquired_by uuid references public.service_staff(user_id),
 reminder_on date,forced_decided_at timestamptz,revision bigint not null default 1,created_at timestamptz not null default clock_timestamp(),
 unique(id,site_id),check((state='pending' and start_on is null)or(state<>'pending' and start_on is not null)),
 check(ended_on is null or ended_on>=start_on),check(state not in('active','cancellation_requested','ended')or(setup_ref is not null and setup_verified_at is not null and email_verified_at is not null)),check(state not in('ended','cancellation_requested') or ended_on is not null),check(jsonb_typeof(price)='object' and jsonb_typeof(contractor)='object')
);
create unique index sales_one_current_contract_v2 on public.sales_contracts(site_id) where state in('pending','active','cancellation_requested');
create table public.sales_invoices(
 id uuid primary key,contract_id uuid not null,site_id text not null,period date not null,state text not null default 'issued' check(state in('issued','void')),
 price jsonb not null,due_on date not null,paid_yen bigint not null default 0,refunded_yen bigint not null default 0,credited_yen bigint not null default 0,
 arrears_confirmed_at timestamptz,revision bigint not null default 1,created_at timestamptz not null default clock_timestamp(),
 foreign key(contract_id,site_id)references public.sales_contracts(id,site_id),unique(site_id,period),
 check(period=date_trunc('month',period)::date),check(paid_yen>=0 and refunded_yen>=0 and refunded_yen<=paid_yen and credited_yen>=0)
);
create table public.sales_payment_attempts(
 id uuid primary key,actor_id uuid not null,invoice_id uuid not null references public.sales_invoices(id),sequence integer not null check(sequence>0),
 kind text not null check(kind in('normal','retry_1','retry_2','manual','customer')),state text not null check(state in('pending','processing','requires_action','succeeded','failed','unknown','blocked')),
 amount_yen bigint not null check(amount_yen>0),retryable boolean,method_revision bigint not null,provider_ref text unique,idempotency_key text not null unique,
 created_at timestamptz not null default clock_timestamp(),resolved_at timestamptz,unique(invoice_id,sequence)
);
create unique index sales_one_inflight_attempt_v2 on public.sales_payment_attempts(invoice_id) where state in('pending','processing','requires_action','unknown');
create unique index sales_one_automatic_step_v2 on public.sales_payment_attempts(invoice_id,kind) where kind in('normal','retry_1','retry_2');
create table public.sales_payment_events(id uuid primary key,invoice_id uuid not null references public.sales_invoices(id),attempt_id uuid references public.sales_payment_attempts(id),provider text not null check(provider in('stripe_test','internal')),event_id text not null,object_ref text not null,kind text not null check(kind in('payment_succeeded','payment_failed','refund_succeeded','credit')),amount_yen bigint not null check(amount_yen>=0),payload_hash text not null check(length(payload_hash)=64),reason text not null default '',created_at timestamptz not null default clock_timestamp(),unique(provider,event_id));
create unique index sales_unique_funds_movement_v2 on public.sales_payment_events(provider,object_ref,kind) where kind in('payment_succeeded','refund_succeeded');
create table public.sales_contract_evidence(id uuid primary key,contract_id uuid not null unique references public.sales_contracts(id),actor_id uuid not null,document jsonb not null,sha256 text not null check(length(sha256)=64),created_at timestamptz not null default clock_timestamp());
create table public.sales_actions(id uuid primary key,actor_id uuid not null,site_id text not null references public.demo_sites(id),hash text not null,result jsonb not null,created_at timestamptz not null default clock_timestamp());
create table public.sales_audit(id uuid primary key default gen_random_uuid(),actor_id uuid not null,site_id text not null references public.demo_sites(id),action text not null,reason text not null default '',details jsonb not null default '{}',created_at timestamptz not null default clock_timestamp());
create table public.sales_mail_outbox(id uuid primary key default gen_random_uuid(),site_id text not null references public.demo_sites(id),kind text not null,dedupe_key text not null unique,payload jsonb not null,state text not null default 'pending' check(state in('pending','processing','sent','failed','unknown')),created_at timestamptz not null default clock_timestamp());
create table public.sales_notices(id uuid primary key,site_id text not null references public.demo_sites(id),contract_id uuid not null references public.sales_contracts(id),kind text not null check(kind in('suspend','force_end')),reason text not null,email_sent_at timestamptz,portal_published_at timestamptz not null default clock_timestamp(),executed_at timestamptz,created_by uuid not null references public.service_staff(user_id));
create table public.sales_application_links(id uuid primary key,site_id text not null references public.demo_sites(id),token_hash text not null unique check(length(token_hash)=64),recipient_email text not null,issued_by uuid not null references public.service_staff(user_id),issued_at timestamptz not null default now(),expires_at timestamptz not null default(now()+interval '30 days'),revoked_at timestamptz,consumed_at timestamptz,bound_customer_id text references public.customers(id),draft jsonb not null default '{}',check(expires_at=issued_at+interval '30 days'));
create unique index sales_one_application_link_v2 on public.sales_application_links(site_id) where revoked_at is null and consumed_at is null;

create function public.sales_append_only_v2() returns trigger language plpgsql security invoker set search_path='' as $$begin raise sqlstate '42501' using message='Append-only evidence/history';end;$$;
create trigger sales_evidence_immutable_v2 before update or delete on public.sales_contract_evidence for each row execute function public.sales_append_only_v2();
create trigger sales_events_immutable_v2 before update or delete on public.sales_payment_events for each row execute function public.sales_append_only_v2();
create trigger sales_audit_immutable_v2 before update or delete on public.sales_audit for each row execute function public.sales_append_only_v2();
create function public.sales_contract_snapshot_guard_v2() returns trigger language plpgsql security invoker set search_path='' as $$begin
 if old.state<>'pending' and(old.site_id,old.customer_id,old.start_on,old.price,old.contractor,old.terms,old.privacy,old.acquired_by,old.setup_ref)is distinct from(new.site_id,new.customer_id,new.start_on,new.price,new.contractor,new.terms,new.privacy,new.acquired_by,new.setup_ref)then raise sqlstate '42501' using message='Immutable contract snapshot';end if;return new;
end;$$;
create trigger sales_contract_snapshot_v2 before update on public.sales_contracts for each row execute function public.sales_contract_snapshot_guard_v2();
create function public.sales_authorize_v2(p_actor uuid,p_site text,p_owner_only boolean default false)
returns text language plpgsql security invoker set search_path='' as $$declare r text;s public.demo_sites;begin
 if p_actor is null or p_site is null or p_owner_only is null then raise sqlstate '42501';end if;
 select role into r from public.service_staff where user_id=p_actor and active;
 select * into s from public.demo_sites where id=p_site;
 if not found then raise sqlstate '42501';end if;
 if r='owner' then return r;end if;
 if p_owner_only then raise sqlstate '42501';end if;
 if r='staff' and s.current_staff_id=p_actor then return r;end if;
 if exists(select 1 from public.customers c where c.id=s.customer_id and c.auth_user_id=p_actor)and not exists(select 1 from public.sales_contracts c where c.site_id=p_site and c.customer_id<>s.customer_id)then return 'customer';end if;
 raise sqlstate '42501';
end;$$;
create function saku_ledger_private.sales_balance_v2(p_invoice uuid) returns bigint language sql stable security invoker set search_path='' as $$select case when state='issued' then greatest(0,(price->>'grossYen')::bigint-credited_yen-paid_yen+refunded_yen)else 0 end from public.sales_invoices where id=p_invoice$$;
create function public.sales_snapshot_v2(p_actor uuid,p_site text) returns jsonb language plpgsql security invoker set search_path='' as $$declare r text;begin
 r:=public.sales_authorize_v2(p_actor,p_site);
 return jsonb_build_object('role',r,'contracts',(select coalesce(jsonb_agg(to_jsonb(c)-'setup_ref'-'method_ref' order by created_at),'[]')from public.sales_contracts c where site_id=p_site),'invoices',(select coalesce(jsonb_agg(to_jsonb(i)||jsonb_build_object('balanceYen',saku_ledger_private.sales_balance_v2(i.id))order by period),'[]')from public.sales_invoices i where site_id=p_site),'attempts',(select coalesce(jsonb_agg(to_jsonb(a)-'idempotency_key'-'provider_ref' order by a.created_at),'[]')from public.sales_payment_attempts a join public.sales_invoices i on i.id=a.invoice_id where i.site_id=p_site),'publication',(select publish_status from public.demo_sites where id=p_site),'notices',(select coalesce(jsonb_agg(to_jsonb(n)),'[]')from public.sales_notices n where site_id=p_site));
end;$$;

-- Only trusted server verification adapters call this; not exposed by the public command API.
create function public.sales_record_setup_v2(p_contract uuid,p_actor uuid,p_setup_ref text,p_verified_email boolean,p_mode text)
returns void language plpgsql security invoker set search_path='' as $$declare c public.sales_contracts;begin
 select * into c from public.sales_contracts where id=p_contract for update;
 if not found or c.state<>'pending' or p_mode is distinct from 'stripe_test' or p_verified_email is distinct from true or p_setup_ref is null or p_setup_ref !~ '^seti_[A-Za-z0-9]+$' or not exists(select 1 from public.customers where id=c.customer_id and auth_user_id=p_actor)then raise sqlstate '42501';end if;
 update public.sales_contracts set setup_ref=p_setup_ref,method_ref=p_setup_ref,setup_verified_at=clock_timestamp(),email_verified_at=clock_timestamp(),revision=revision+1 where id=c.id;
end;$$;

create function public.sales_ledger_command_v2(p_actor uuid,p_site text,p_action text,p_data jsonb,p_request uuid,p_revision bigint default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r text;c public.sales_contracts;i public.sales_invoices;n public.sales_notices;old public.sales_actions;h text;result jsonb;today date:=(clock_timestamp()at time zone'Asia/Tokyo')::date;finish date;first_cancel date;overdue integer;reason text;notice_start timestamptz;link public.sales_application_links;
begin
 if jsonb_typeof(p_data)is distinct from'object'or octet_length(p_data::text)>200000 then raise sqlstate '22023';end if;
 r:=public.sales_authorize_v2(p_actor,p_site);
 if p_action='snapshot' then return public.sales_snapshot_v2(p_actor,p_site);end if;
 if p_request is null then raise sqlstate '22023';end if;
 if p_action in('draft','issue','notice','suspend','force_end','force_withdraw','exception_cancel','link_issue','link_revoke','assign')and r<>'owner'then raise sqlstate '42501';end if;
 if p_action in('activate','cancel','withdraw','reminder')and r<>'customer'then raise sqlstate '42501';end if;
 if p_action is null or p_action not in('draft','issue','activate','cancel','withdraw','reminder','notice','suspend','force_end','force_withdraw','exception_cancel','link_issue','link_revoke','assign')then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=p_site for update;
 h:=encode(sha256(convert_to(jsonb_build_array(p_actor,p_site,p_action,p_data,p_revision)::text,'UTF8')),'hex');
 select * into old from public.sales_actions where id=p_request;
 if found then if old.actor_id<>p_actor or old.site_id<>p_site or old.hash<>h then raise sqlstate 'PT409' using message='Request collision';end if;return old.result||'{"replayed":true}'::jsonb;end if;
 select * into c from public.sales_contracts where site_id=p_site order by created_at desc limit 1 for update;
 r:=public.sales_authorize_v2(p_actor,p_site);
 if p_action in('draft','issue','notice','suspend','force_end','force_withdraw','exception_cancel','link_issue','link_revoke','assign')and r<>'owner'then raise sqlstate '42501';end if;
 if p_action not in('draft','link_issue','link_revoke','assign')then
  if c.id is null or p_revision is null or c.revision<>p_revision then raise sqlstate 'PT409' using message='Contract revision';end if;
 end if;
 if c.start_on is not null then first_cancel:=(date_trunc('month',c.start_on)+interval '6 months')::date;end if;
 if c.ended_on is not null and clock_timestamp()>=(c.ended_on+1)::timestamp at time zone'Asia/Tokyo' and p_action in('cancel','withdraw','force_withdraw','reminder')then raise sqlstate 'PT409' using message='Contract expired';end if;
 if p_action='draft'then
  if c.id is not null and c.state in('pending','active','cancellation_requested')or exists(select 1 from public.sales_invoices where site_id=p_site and saku_ledger_private.sales_balance_v2(id)>0)then raise sqlstate 'PT409' using message='Existing contract or debt';end if;
  if not exists(select 1 from public.customers cu join public.demo_sites s on s.customer_id=cu.id where s.id=p_site and cu.id=p_data->>'customerId')then raise sqlstate '42501';end if;
  if p_data#>>'{price,netYen}' is distinct from'2980'or p_data#>>'{price,taxBps}'is distinct from'1000'or p_data#>>'{price,taxYen}'is distinct from'298'or p_data#>>'{price,grossYen}'is distinct from'3278'or coalesce(p_data#>>'{price,version}','')='' or jsonb_typeof(p_data->'contractor')is distinct from'object'or coalesce(p_data#>>'{terms,version}','')=''or coalesce(p_data#>>'{terms,text}','')=''or coalesce(p_data#>>'{privacy,text}','')=''then raise sqlstate '22023';end if;
  insert into public.sales_contracts(id,site_id,customer_id,state,price,contractor,terms,privacy,acquired_by)values((p_data->>'id')::uuid,p_site,p_data->>'customerId','pending',p_data->'price',p_data->'contractor',p_data->'terms',p_data->'privacy',p_actor) returning * into c;
 elsif p_action='activate'then
  if c.state<>'pending'or c.setup_verified_at is null or c.email_verified_at is null or p_data->>'termsVersion'is distinct from c.terms->>'version'or p_data->'accepted' is distinct from'true'::jsonb then raise sqlstate 'PT409' using message='Verified application incomplete';end if;
  if not exists(select 1 from public.sales_application_links where site_id=p_site and bound_customer_id=c.customer_id and revoked_at is null and consumed_at is null and expires_at>clock_timestamp())then raise sqlstate 'PT409' using message='Application link required';end if;
  if exists(select 1 from jsonb_array_elements_text('["monthly_price","no_initial_fee","no_proration","minimum_six_months","no_early_cancellation","minimum_total","automatic_renewal","automatic_card_payment","next_month_twentieth","arrears_policy","terms","privacy"]') k where p_data->'consents'->k is distinct from'true'::jsonb)then raise sqlstate '22023';end if;
  update public.sales_contracts set state='active',start_on=today,revision=revision+1 where id=c.id;
  if coalesce(p_data#>>'{context,ip}','')=''or coalesce(p_data#>>'{context,userAgent}','')=''then raise sqlstate '22023';end if;
  insert into public.sales_contract_evidence(id,contract_id,actor_id,document,sha256)values(gen_random_uuid(),c.id,p_actor,jsonb_build_object('contractor',c.contractor,'price',c.price,'terms',c.terms,'privacy',c.privacy,'consents',p_data->'consents','context',p_data->'context','acceptedAt',clock_timestamp(),'verification',jsonb_build_object('setupRef',c.setup_ref,'emailAt',c.email_verified_at)),encode(sha256(convert_to(jsonb_build_array(c.contractor,c.price,c.terms,c.privacy,p_data->'consents',p_data->'context',c.setup_ref)::text,'UTF8')),'hex'));
  update public.sales_application_links set consumed_at=clock_timestamp()where site_id=p_site and revoked_at is null and consumed_at is null;
  insert into public.sales_mail_outbox(site_id,kind,dedupe_key,payload)values(p_site,'contract_confirmed',c.id||':confirmed',jsonb_build_object('contractId',c.id));
 elsif p_action='issue'then
  if c.state not in('active','cancellation_requested','ended')or(p_data->>'period')::date<>date_trunc('month',(p_data->>'period')::date)::date or(p_data->>'period')::date<date_trunc('month',c.start_on)::date or(p_data->>'period')::date>=date_trunc('month',today)::date or(c.ended_on is not null and(p_data->>'period')::date>date_trunc('month',c.ended_on)::date)then raise sqlstate 'PT409';end if;
  insert into public.sales_invoices(id,contract_id,site_id,period,price,due_on)values((p_data->>'id')::uuid,c.id,p_site,(p_data->>'period')::date,c.price,((p_data->>'period')::date+interval'1 month 19 days')::date);
 elsif p_action in('cancel','withdraw','reminder')then
  if c.state not in('active','cancellation_requested')then raise sqlstate 'PT409';end if;
  if p_action='cancel'then if today<first_cancel or c.ended_on is not null then raise sqlstate 'PT409';end if;finish:=(date_trunc('month',today)+interval'1 month -1 day')::date;update public.sales_contracts set state='cancellation_requested',ended_on=finish,end_kind='voluntary',revision=revision+1 where id=c.id;
   insert into public.sales_mail_outbox(site_id,kind,dedupe_key,payload)values(p_site,'cancellation',p_request||':cancel',jsonb_build_object('endOn',finish,'finalServiceMonth',to_char(finish,'YYYY-MM'),'finalPaymentOn',(date_trunc('month',finish)+interval'1 month 19 days')::date));
  elsif p_action='withdraw'then if c.end_kind<>'voluntary' or c.state<>'cancellation_requested'then raise sqlstate 'PT409';end if;update public.sales_contracts set state='active',ended_on=null,end_kind=null,revision=revision+1 where id=c.id;
  else if today>=first_cancel or c.ended_on is not null then raise sqlstate 'PT409';end if;update public.sales_contracts set reminder_on=first_cancel,revision=revision+1 where id=c.id;
  end if;
 elsif p_action in('notice','suspend','force_end','force_withdraw','exception_cancel')then
  reason:=btrim(coalesce(p_data->>'reason',''));if length(reason)not between 1 and 2000 then raise sqlstate '22023';end if;
  select count(*)into overdue from public.sales_invoices where site_id=p_site and arrears_confirmed_at is not null and saku_ledger_private.sales_balance_v2(id)>0;
  if p_action='exception_cancel'then
   if c.state<>'active'or p_data->>'category' is null or p_data->>'category'not in('mistake','duplicate','fraud','system_error','statutory')then raise sqlstate 'PT409';end if;
   update public.sales_contracts set state='cancelled',ended_on=today,end_kind='exceptional',revision=revision+1 where id=c.id;
  elsif p_action='force_withdraw'then
   if c.end_kind<>'forced' or c.state<>'cancellation_requested'then raise sqlstate 'PT409';end if;
   update public.sales_contracts set state='active',ended_on=null,end_kind=null,forced_decided_at=null,revision=revision+1 where id=c.id;
  else
   if c.state not in('active','cancellation_requested')or today<first_cancel then raise sqlstate 'PT409';end if;
   if p_action='notice'then
    if(p_data->>'kind'='suspend'and(overdue<3 or overdue>5))or(p_data->>'kind'='force_end'and overdue<6)or p_data->>'kind'not in('suspend','force_end')then raise sqlstate 'PT409';end if;
    insert into public.sales_notices(id,site_id,contract_id,kind,reason,created_by)values((p_data->>'id')::uuid,p_site,c.id,p_data->>'kind',reason,p_actor);
    insert into public.sales_mail_outbox(site_id,kind,dedupe_key,payload)values(p_site,'arrears_notice',p_request||':notice',jsonb_build_object('noticeId',p_data->>'id','kind',p_data->>'kind'));
   else
    select * into n from public.sales_notices where id=(p_data->>'noticeId')::uuid and site_id=p_site and contract_id=c.id for update;
    if not found or n.executed_at is not null or n.email_sent_at is null then raise sqlstate 'PT409';end if;
    notice_start:=greatest(n.email_sent_at,n.portal_published_at);
    if p_action='suspend'then if n.kind<>'suspend'or overdue<3 or overdue>5 or clock_timestamp()<notice_start+interval'7 days'then raise sqlstate 'PT409';end if;update public.demo_sites set publish_status='suspended'where id=p_site;
    else if n.kind<>'force_end'or overdue<6 or clock_timestamp()<notice_start+interval'14 days'then raise sqlstate 'PT409';end if;update public.sales_contracts set state='cancellation_requested',ended_on=(date_trunc('month',today)+interval'1 month -1 day')::date,end_kind='forced',forced_decided_at=clock_timestamp(),revision=revision+1 where id=c.id;end if;
    update public.sales_notices set executed_at=clock_timestamp()where id=n.id;
   end if;
  end if;
 elsif p_action='assign'then
  if not exists(select 1 from public.service_staff where user_id=(p_data->>'staffId')::uuid and active)then raise sqlstate '42501';end if;
  update public.demo_sites set current_staff_id=(p_data->>'staffId')::uuid where id=p_site;
 elsif p_action='link_issue'then
  if c.id is not null and c.state in('active','cancellation_requested')then raise sqlstate 'PT409';end if;
  update public.sales_application_links set revoked_at=clock_timestamp()where site_id=p_site and revoked_at is null and consumed_at is null;
  insert into public.sales_application_links(id,site_id,token_hash,recipient_email,issued_by)values((p_data->>'id')::uuid,p_site,p_data->>'tokenHash',lower(p_data->>'email'),p_actor);
 elsif p_action='link_revoke'then
  update public.sales_application_links set revoked_at=clock_timestamp()where id=(p_data->>'id')::uuid and site_id=p_site and consumed_at is null;
 end if;
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,p_action,coalesce(reason,''),jsonb_build_object('requestId',p_request));
 result:=jsonb_build_object('saved',true,'requestId',p_request,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 return result;
end;$$;

-- Application secrets are hashed. Recipient/customer binding and expiry checked on every resume.
create function public.sales_application_resume_v2(p_actor uuid,p_hash text,p_draft jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$declare l public.sales_application_links;customer text;begin
 select * into l from public.sales_application_links where token_hash=p_hash;
 if not found then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites where id=l.site_id for update;
 select * into l from public.sales_application_links where token_hash=p_hash for update;
 if not found or l.revoked_at is not null or l.consumed_at is not null or l.expires_at<=clock_timestamp()then raise sqlstate '42501';end if;
 select id into customer from public.customers where auth_user_id=p_actor and lower(contact_email)=l.recipient_email;
 if customer is null or(l.bound_customer_id is not null and l.bound_customer_id<>customer)then raise sqlstate '42501';end if;
 if p_draft is not null then
 if jsonb_typeof(p_draft)<>'object'or octet_length(p_draft::text)>20000 then raise sqlstate '22023';end if;
 if exists(select 1 from jsonb_each(p_draft) j where key not in('kind','legalName','tradeName','representative','applicant','address','phone','email','invoiceName','corporateNumber','storeName','storeAddress','storePhone','domain1','domain2','domain3','step') or jsonb_typeof(value)<>'string')then raise sqlstate '22023';end if;end if;
 if exists(select 1 from public.demo_sites where id=l.site_id and customer_id is not null and customer_id<>customer)then raise sqlstate '42501';end if;
 update public.demo_sites set customer_id=customer where id=l.site_id and customer_id is null;
 update public.sales_application_links set bound_customer_id=customer,draft=coalesce(p_draft,draft)where id=l.id;
 return jsonb_build_object('siteId',l.site_id,'expiresAt',l.expires_at,'draft',coalesce(p_draft,l.draft));
end;$$;

-- Requests are durable reservations only; no Stripe request is made in SQL.
create function public.sales_request_payment_v2(p_actor uuid,p_invoice uuid,p_kind text,p_request uuid,p_revision bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$declare i public.sales_invoices;c public.sales_contracts;a public.sales_payment_attempts;r text;today date:=(clock_timestamp()at time zone'Asia/Tokyo')::date;scheduled date;blocked boolean;amount bigint;begin
 select * into i from public.sales_invoices where id=p_invoice;if not found then raise sqlstate '42501';end if;
 perform 1 from public.demo_sites where id=i.site_id for update;r:=public.sales_authorize_v2(p_actor,i.site_id);
 select * into i from public.sales_invoices where id=p_invoice for update;
 select * into c from public.sales_contracts where id=i.contract_id for update;
 if(p_kind='customer'and r<>'customer')or(p_kind<>'customer'and r<>'owner')then raise sqlstate '42501';end if;
 select * into a from public.sales_payment_attempts where id=p_request;
 if found then if a.actor_id<>p_actor or a.invoice_id<>p_invoice or a.kind<>p_kind then raise sqlstate 'PT409';end if;return jsonb_build_object('attemptId',a.id,'state',a.state,'replayed',true);end if;
 if p_kind is null or p_kind not in('normal','retry_1','retry_2','manual','customer')or p_revision is null or i.revision<>p_revision then raise sqlstate 'PT409';end if;
 if(p_kind='customer'and r<>'customer')or(p_kind<>'customer'and r<>'owner')then raise sqlstate '42501';end if;
 amount:=saku_ledger_private.sales_balance_v2(i.id);
 if amount<=0 or i.state<>'issued'or exists(select 1 from public.sales_payment_attempts where invoice_id=i.id and state in('pending','processing','requires_action','unknown'))then raise sqlstate 'PT409';end if;
 if p_kind='customer' and i.arrears_confirmed_at is null then raise sqlstate 'PT409';end if;
 if p_kind='manual'and today<i.due_on then raise sqlstate 'PT409';end if;
 if p_kind in('normal','retry_1','retry_2')then
  scheduled:=(i.period+case p_kind when'normal'then interval'1 month 19 days'when'retry_1'then interval'1 month 24 days'else interval'2 months 4 days'end)::date;
  if today<>scheduled or exists(select 1 from public.sales_payment_attempts where invoice_id=i.id and kind=p_kind)then raise sqlstate 'PT409';end if;
  if p_kind<>'normal'and not exists(select 1 from public.sales_payment_attempts where invoice_id=i.id and kind=case p_kind when'retry_1'then'normal'else'retry_1'end and state in('failed','blocked'))then raise sqlstate 'PT409';end if;
 end if;
 select exists(select 1 from public.sales_payment_attempts where invoice_id=i.id and retryable=false and method_revision=c.method_revision)into blocked;
 if blocked and p_kind in('manual','customer')then raise sqlstate 'PT409' using message='Change card before payment';end if;
 insert into public.sales_payment_attempts(id,actor_id,invoice_id,sequence,kind,state,amount_yen,retryable,method_revision,idempotency_key,resolved_at)
 values(p_request,p_actor,i.id,(select coalesce(max(sequence),0)+1 from public.sales_payment_attempts where invoice_id=i.id),p_kind,case when blocked then'blocked'else'pending'end,amount,case when blocked then false else null end,c.method_revision,'saku-v2:'||p_request,case when blocked then clock_timestamp()else null end);
 if blocked and p_kind='retry_2'then update public.sales_invoices set arrears_confirmed_at=coalesce(arrears_confirmed_at,clock_timestamp()),revision=revision+1 where id=i.id;else update public.sales_invoices set revision=revision+1 where id=i.id;end if;
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,i.site_id,'payment_request',jsonb_build_object('attemptId',p_request,'blocked',blocked));
 return jsonb_build_object('attemptId',p_request,'state',case when blocked then'blocked'else'pending'end,'replayed',false,'providerDispatchEnabled',false);
end;$$;

-- Internal verified webhook adapter only. Public user API never routes to this RPC.
create function public.sales_record_payment_v2(p_attempt uuid,p_event_id text,p_intent text,p_succeeded boolean,p_retryable boolean,p_amount bigint,p_currency text)
returns jsonb language plpgsql security invoker set search_path='' as $$declare a public.sales_payment_attempts;i public.sales_invoices;h text;e public.sales_payment_events;begin
 if p_event_id is null or p_event_id !~ '^evt_[A-Za-z0-9]+$'or p_intent is null or p_intent !~ '^pi_[A-Za-z0-9]+$'or p_succeeded is null or p_currency is distinct from'jpy'then raise sqlstate '22023';end if;
 select * into a from public.sales_payment_attempts where id=p_attempt;if not found then raise sqlstate '42501';end if;
 select * into i from public.sales_invoices where id=a.invoice_id for update;
 select * into a from public.sales_payment_attempts where id=p_attempt for update;
 if p_amount is null or p_amount<>a.amount_yen or(a.provider_ref is not null and a.provider_ref<>p_intent)then raise sqlstate 'PT409';end if;
 h:=encode(sha256(convert_to(jsonb_build_array(p_attempt,p_event_id,p_intent,p_succeeded,p_retryable,p_amount,p_currency)::text,'UTF8')),'hex');
 select * into e from public.sales_payment_events where provider='stripe_test'and event_id=p_event_id;
 if found then if e.payload_hash<>h then raise sqlstate 'PT409';end if;return jsonb_build_object('replayed',true);end if;
 if p_succeeded and exists(select 1 from public.sales_payment_events where provider='stripe_test'and object_ref=p_intent and kind='payment_succeeded')then return jsonb_build_object('replayed',true);end if;
 insert into public.sales_payment_events(id,invoice_id,attempt_id,provider,event_id,object_ref,kind,amount_yen,payload_hash)values(gen_random_uuid(),i.id,a.id,'stripe_test',p_event_id,p_intent,case when p_succeeded then'payment_succeeded'else'payment_failed'end,p_amount,h);
 if p_succeeded then update public.sales_payment_attempts set state='succeeded',provider_ref=p_intent,resolved_at=clock_timestamp()where id=a.id;update public.sales_invoices set paid_yen=paid_yen+p_amount,revision=revision+1 where id=i.id;
 elsif a.state<>'succeeded'then
  update public.sales_payment_attempts set state='failed',provider_ref=p_intent,retryable=p_retryable,resolved_at=clock_timestamp()where id=a.id;
  update public.sales_invoices set revision=revision+1,arrears_confirmed_at=case when a.kind='retry_2'and(clock_timestamp()at time zone'Asia/Tokyo')::date>=(i.period+interval'2 months 4 days')::date then coalesce(arrears_confirmed_at,clock_timestamp())else arrears_confirmed_at end where id=i.id;
  if p_retryable is false then insert into public.sales_mail_outbox(site_id,kind,dedupe_key,payload)values(i.site_id,'change_card',a.id||':card',jsonb_build_object('invoiceId',i.id))on conflict(dedupe_key)do nothing;end if;
 end if;
 return jsonb_build_object('saved',true,'replayed',false);
end;$$;
create function public.sales_record_card_change_v2(p_actor uuid,p_contract uuid,p_setup_ref text,p_mode text)
returns void language plpgsql security invoker set search_path='' as $$declare c public.sales_contracts;begin
 select * into c from public.sales_contracts where id=p_contract for update;
 if not found or public.sales_authorize_v2(p_actor,c.site_id)<>'customer'or p_mode is distinct from'stripe_test'or p_setup_ref is null or p_setup_ref !~ '^seti_[A-Za-z0-9]+$'then raise sqlstate '42501';end if;
 if c.state in('ended','cancelled')or(c.ended_on is not null and clock_timestamp()>=(c.ended_on+1)::timestamp at time zone'Asia/Tokyo')then if not exists(select 1 from public.sales_invoices where site_id=c.site_id and saku_ledger_private.sales_balance_v2(id)>0)then raise sqlstate 'PT409';end if;end if;
 update public.sales_contracts set method_ref=p_setup_ref,method_revision=method_revision+1,revision=revision+1 where id=c.id;
end;$$;
create function public.sales_notice_delivered_v2(p_notice uuid,p_provider_ref text)
returns void language plpgsql security invoker set search_path='' as $$begin
 if p_provider_ref is null or length(p_provider_ref)not between 1 and 200 then raise sqlstate '22023';end if;
 update public.sales_notices set email_sent_at=coalesce(email_sent_at,clock_timestamp())where id=p_notice;
end;$$;
create function public.sales_command_status_v2(p_actor uuid,p_site text,p_request uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$begin
 perform public.sales_authorize_v2(p_actor,p_site);return(select result from public.sales_actions where id=p_request and actor_id=p_actor and site_id=p_site);
end;$$;

do $$declare t text;begin foreach t in array array['service_staff','sales_contracts','sales_invoices','sales_payment_attempts','sales_payment_events','sales_contract_evidence','sales_actions','sales_audit','sales_mail_outbox','sales_notices','sales_application_links']loop
 execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);execute format('grant select,insert on public.%I to service_role',t);
 end loop;end;$$;
-- Owner registry is never writable by the runtime role. Bootstrap is separate approval.
revoke insert on public.service_staff from service_role;
grant update on public.sales_contracts,public.sales_invoices,public.sales_payment_attempts,public.sales_mail_outbox,public.sales_notices,public.sales_application_links to service_role;
revoke all on function public.sales_append_only_v2(),public.sales_authorize_v2(uuid,text,boolean),saku_ledger_private.sales_balance_v2(uuid),public.sales_snapshot_v2(uuid,text),public.sales_record_setup_v2(uuid,uuid,text,boolean,text),public.sales_ledger_command_v2(uuid,text,text,jsonb,uuid,bigint),public.sales_application_resume_v2(uuid,text,jsonb)from public,anon,authenticated;
grant execute on function public.sales_append_only_v2(),public.sales_authorize_v2(uuid,text,boolean),saku_ledger_private.sales_balance_v2(uuid),public.sales_snapshot_v2(uuid,text),public.sales_record_setup_v2(uuid,uuid,text,boolean,text),public.sales_ledger_command_v2(uuid,text,text,jsonb,uuid,bigint),public.sales_application_resume_v2(uuid,text,jsonb)to service_role;
revoke all on function public.sales_contract_snapshot_guard_v2(),public.sales_request_payment_v2(uuid,uuid,text,uuid,bigint),public.sales_record_payment_v2(uuid,text,text,boolean,boolean,bigint,text),public.sales_record_card_change_v2(uuid,uuid,text,text),public.sales_notice_delivered_v2(uuid,text),public.sales_command_status_v2(uuid,text,uuid)from public,anon,authenticated;
grant execute on function public.sales_contract_snapshot_guard_v2(),public.sales_request_payment_v2(uuid,uuid,text,uuid,bigint),public.sales_record_payment_v2(uuid,text,text,boolean,boolean,bigint,text),public.sales_record_card_change_v2(uuid,uuid,text,text),public.sales_notice_delivered_v2(uuid,text),public.sales_command_status_v2(uuid,text,uuid)to service_role;
create function public.sales_invoice_snapshot_guard_v2()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if(old.site_id,old.contract_id,old.period,old.price,old.due_on)is distinct from(new.site_id,new.contract_id,new.period,new.price,new.due_on)then raise sqlstate '42501'using message='Immutable invoice snapshot';end if;return new;
end;$$;
create trigger sales_invoice_snapshot_v2 before update on public.sales_invoices for each row execute function public.sales_invoice_snapshot_guard_v2();
revoke all on function public.sales_invoice_snapshot_guard_v2()from public,anon,authenticated;
grant execute on function public.sales_invoice_snapshot_guard_v2()to service_role;

commit;
