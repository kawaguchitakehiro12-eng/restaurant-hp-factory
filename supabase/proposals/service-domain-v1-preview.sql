-- Internal domain request/approval ledger only. No purchase/DNS/SSL/redirect activation.
begin;
create table public.sales_domains(
 site_id text primary key references public.demo_sites(id),contract_id uuid not null,
 state text not null check(state in('requested','approved','renewal_stopped')),
 domain text unique,registration_estimate_yen integer,renewal_estimate_yen integer,quote_at timestamptz,
 renewal_enabled boolean not null default false,external_stop_pending boolean not null default false,
 revision bigint not null default 1,updated_at timestamptz not null default clock_timestamp(),
 foreign key(contract_id,site_id)references public.sales_contracts(id,site_id),
 check(domain is null or domain~'^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.com$'),
 check(domain is null or domain!~'^xn--'),
 check(registration_estimate_yen between 0 and 2500),check(renewal_estimate_yen between 0 and 2500),
 check(state<>'approved'or(domain is not null and registration_estimate_yen is not null and renewal_estimate_yen is not null and quote_at is not null)),
 check(not renewal_enabled)
);
alter table public.sales_domains enable row level security;
revoke all on public.sales_domains from public,anon,authenticated;
grant select,insert,update on public.sales_domains to service_role;
create function public.sales_domain_read_v1(p_actor uuid,p_site text)returns jsonb language plpgsql security invoker set search_path=''as $$declare role text;item jsonb;begin
 role:=public.sales_authorize_v2(p_actor,p_site);
 select jsonb_build_object('contractId',contract_id,'state',state,'domain',domain,'registrationEstimateYen',registration_estimate_yen,'renewalEstimateYen',renewal_estimate_yen,'quoteAt',quote_at,'revision',revision,'renewalEnabled',renewal_enabled,'externalStopPending',external_stop_pending)into item from public.sales_domains where site_id=p_site;
 return jsonb_build_object('role',role,'siteId',p_site,'item',item,'externalVerified',false,'purchaseAuthorized',false);
end;$$;
create function public.sales_domain_command_v1(p_actor uuid,p_site text,p_action text,p_data jsonb,p_request uuid,p_revision bigint,p_reauthenticated_at timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare c public.sales_contracts;d public.sales_domains;a public.sales_actions;h text;result jsonb;reason text;choice text;begin
 perform 1 from public.demo_sites where id=p_site for update;
 perform public.sales_fresh_owner_v3(p_actor,p_site,p_reauthenticated_at,p_session);
 if p_request is null or p_revision is null or p_revision<0 or p_action is null or p_action not in('request','approve','stop_renewal')or p_data is null or jsonb_typeof(p_data)<>'object'then raise sqlstate '22023';end if;
 reason:=btrim(p_data->>'reason');if reason is null or length(reason)<1 or length(reason)>1000 then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('domain_v1',p_actor,p_site,p_action,p_data,p_revision)::text,'UTF8')),'hex');
 select*into a from public.sales_actions where id=p_request;if found then if a.actor_id<>p_actor or a.site_id<>p_site or a.hash<>h then raise sqlstate 'PT409';end if;return a.result||'{"replayed":true}';end if;
 select*into d from public.sales_domains where site_id=p_site for update;
 if coalesce(d.revision,0)<>p_revision then raise sqlstate 'PT409';end if;
 if p_action='request'then
  if p_data-'contractId'-'reason'<>'{}'::jsonb or d.site_id is not null then raise sqlstate 'PT409';end if;
  select*into c from public.sales_contracts where id=(p_data->>'contractId')::uuid and site_id=p_site;
  if not found or c.state not in('active','cancellation_requested')or(c.ended_on is not null and(clock_timestamp()at time zone'Asia/Tokyo')::date>c.ended_on)or not exists(select 1 from public.sales_contract_evidence where contract_id=c.id)then raise sqlstate 'PT409';end if;
  insert into public.sales_domains(site_id,contract_id,state)values(p_site,c.id,'requested')returning*into d;
 elsif p_action='approve'then
  if p_data-'domain'-'registrationEstimateYen'-'renewalEstimateYen'-'quoteAt'-'reason'<>'{}'::jsonb or d.state is distinct from'requested'then raise sqlstate 'PT409';end if;
  select*into c from public.sales_contracts where id=d.contract_id and site_id=p_site;
  if c.state not in('active','cancellation_requested')or(c.ended_on is not null and(clock_timestamp()at time zone'Asia/Tokyo')::date>c.ended_on)then raise sqlstate 'PT409';end if;
  choice:=p_data->>'domain';
  if choice is null or choice!~'^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.com$'or choice~'^xn--'or not exists(select 1 from generate_series(1,5)n where c.contractor->>('domain'||n)=choice)then raise sqlstate '22023';end if;
  if jsonb_typeof(p_data->'registrationEstimateYen')is distinct from'number'or jsonb_typeof(p_data->'renewalEstimateYen')is distinct from'number'or(p_data->>'registrationEstimateYen')!~'^[0-9]{1,4}$'or(p_data->>'renewalEstimateYen')!~'^[0-9]{1,4}$'or(p_data->>'registrationEstimateYen')::integer>2500 or(p_data->>'renewalEstimateYen')::integer>2500 or p_data->>'quoteAt'is null or(p_data->>'quoteAt')::timestamptz>clock_timestamp()or(p_data->>'quoteAt')::timestamptz<clock_timestamp()-interval'24 hours'then raise sqlstate '22023';end if;
  update public.sales_domains set domain=choice,state='approved',registration_estimate_yen=(p_data->>'registrationEstimateYen')::integer,renewal_estimate_yen=(p_data->>'renewalEstimateYen')::integer,quote_at=(p_data->>'quoteAt')::timestamptz,revision=revision+1,updated_at=clock_timestamp()where site_id=p_site returning*into d;
 else
  if p_data-'reason'<>'{}'::jsonb or d.site_id is null then raise sqlstate '22023';end if;
  update public.sales_domains set state='renewal_stopped',renewal_enabled=false,external_stop_pending=(domain is not null),revision=revision+1,updated_at=clock_timestamp()where site_id=p_site returning*into d;
 end if;
 result:=jsonb_build_object('saved',true,'requestId',p_request,'siteId',p_site,'revision',d.revision,'state',d.state,'purchaseAuthorized',false,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,'domain_'||p_action,reason,jsonb_build_object('requestId',p_request,'contractId',d.contract_id,'domain',d.domain,'revision',d.revision,'externalVerified',false,'sessionId',p_session));
 return result;
end;$$;
create function public.sales_lifecycle_tick_v2(p_actor uuid,p_site text,p_contract uuid,p_revision bigint,p_request uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare result jsonb;begin
 result:=public.sales_lifecycle_tick_v1(p_actor,p_site,p_contract,p_revision,p_request);
 if result->>'ended'='true'then update public.sales_domains set state='renewal_stopped',renewal_enabled=false,external_stop_pending=(domain is not null),revision=revision+1,updated_at=clock_timestamp()where site_id=p_site and contract_id=p_contract and state<>'renewal_stopped';end if;
 return result;
end;$$;
revoke all on function public.sales_domain_read_v1(uuid,text),public.sales_domain_command_v1(uuid,text,text,jsonb,uuid,bigint,timestamptz,uuid),public.sales_lifecycle_tick_v2(uuid,text,uuid,bigint,uuid)from public,anon,authenticated;
grant execute on function public.sales_domain_read_v1(uuid,text),public.sales_domain_command_v1(uuid,text,text,jsonb,uuid,bigint,timestamptz,uuid),public.sales_lifecycle_tick_v2(uuid,text,uuid,bigint,uuid)to service_role;
commit;
