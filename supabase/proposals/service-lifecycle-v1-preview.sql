-- Canonical lifecycle tick. Preview only, no provider, charge, image deletion or mail dispatch.
begin;
create function public.sales_lifecycle_tick_v1(p_actor uuid,p_site text,p_contract uuid,p_revision bigint,p_request uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare c public.sales_contracts;prior public.sales_actions;h text;result jsonb;ended boolean:=false;reminder boolean:=false;today date:=(clock_timestamp()at time zone'Asia/Tokyo')::date;begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 if p_request is null or p_contract is null or p_revision is null or p_revision<1 then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=p_site for update;
 perform public.sales_authorize_v2(p_actor,p_site,true);
 h:=encode(sha256(convert_to(jsonb_build_array('lifecycle_v1',p_actor,p_site,p_contract,p_revision)::text,'UTF8')),'hex');
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>p_site or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 select * into c from public.sales_contracts where id=p_contract and site_id=p_site for update;
 if not found then raise sqlstate '42501';end if;
 if c.revision<>p_revision then raise sqlstate 'PT409';end if;
 if c.state='cancellation_requested'and c.ended_on is not null and today>c.ended_on then
  update public.sales_contracts set state='ended',revision=revision+1 where id=c.id returning * into c;ended:=true;
  -- A late tick for a previous contract must never stop a newer contract's HP.
  if not exists(select 1 from public.sales_contracts where site_id=p_site and id<>c.id and state in('pending','active','cancellation_requested'))then update public.demo_sites set publish_status='draft'where id=p_site;end if;
 elsif c.state='active'and c.reminder_on is not null and c.start_on is not null and c.reminder_on=(date_trunc('month',c.start_on)+interval'6 months')::date and today>=c.reminder_on and(c.ended_on is null or today<=c.ended_on)then
  insert into public.sales_mail_outbox(site_id,kind,dedupe_key,payload)values(p_site,'cancellation_reminder','contract:'||c.id||':reminder:'||c.reminder_on,jsonb_build_object('contractId',c.id,'availableOn',c.reminder_on,'testOnly',true))on conflict(dedupe_key)do nothing;reminder:=found;
 end if;
 result:=jsonb_build_object('saved',true,'requestId',p_request,'contractId',c.id,'revision',c.revision,'ended',ended,'reminderQueued',reminder,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 if ended or reminder then insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,p_site,'lifecycle_tick',jsonb_build_object('contractId',c.id,'endOn',c.ended_on,'ended',ended,'reminderQueued',reminder,'domainRenewalStopPending',ended,'requestId',p_request));end if;
 return result;
end;$$;
revoke all on function public.sales_lifecycle_tick_v1(uuid,text,uuid,bigint,uuid)from public,anon,authenticated;
grant execute on function public.sales_lifecycle_tick_v1(uuid,text,uuid,bigint,uuid)to service_role;
commit;
