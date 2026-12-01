begin;
create or replace function public.sales_authorize_v2(p_actor uuid,p_site text,p_owner_only boolean default false)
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

create or replace function public.sales_ledger_command_v2(p_actor uuid,p_site text,p_action text,p_data jsonb,p_request uuid,p_revision bigint default null)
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


create function public.sales_invoice_snapshot_guard_v2()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if(old.site_id,old.contract_id,old.period,old.price,old.due_on)is distinct from(new.site_id,new.contract_id,new.period,new.price,new.due_on)then raise sqlstate '42501'using message='Immutable invoice snapshot';end if;return new;
end;$$;
create trigger sales_invoice_snapshot_v2 before update on public.sales_invoices for each row execute function public.sales_invoice_snapshot_guard_v2();
revoke all on function public.sales_invoice_snapshot_guard_v2()from public,anon,authenticated;
grant execute on function public.sales_invoice_snapshot_guard_v2()to service_role;

commit;
