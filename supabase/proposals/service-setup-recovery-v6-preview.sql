-- Owner-only reconciliation of a TEST provider object. Never dispatches/reissues or reactivates an application.
begin;
create function public.sales_setup_inspect_v6(p_actor uuid,p_setup uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare s public.sales_setup_sessions;begin
 select * into s from public.sales_setup_sessions where id=p_setup;
 if not found then raise sqlstate '42501';end if;
 perform public.sales_authorize_v2(p_actor,s.site_id,true);
 return to_jsonb(s)-'customer_key'-'setup_key';
end;$$;
create function public.sales_setup_reconcile_v6(p_actor uuid,p_setup uuid,p_revision bigint,p_kind text,p_provider_ref text,p_reason text,p_request uuid,p_reauthenticated_at timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare s public.sales_setup_sessions;prior public.sales_actions;h text;result jsonb;before_state text;begin
 select * into s from public.sales_setup_sessions where id=p_setup;
 if not found then raise sqlstate '42501';end if;
 perform public.sales_authorize_v2(p_actor,s.site_id,true);
 perform 1 from public.demo_sites where id=s.site_id for update;
 perform public.sales_fresh_owner_v3(p_actor,s.site_id,p_reauthenticated_at,p_session);
 perform pg_advisory_xact_lock(hashtextextended(s.customer_id,4));
 select * into s from public.sales_setup_sessions where id=p_setup for update;
 if p_request is null or p_revision is null or p_kind is null or p_kind not in('customer','setup')or p_provider_ref is null or p_reason is null or length(btrim(p_reason))not between 1 and 2000 or(p_kind='customer'and p_provider_ref!~'^cus_[A-Za-z0-9]+$')or(p_kind='setup'and p_provider_ref!~'^seti_[A-Za-z0-9]+$')then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('setup_recovery_v6',p_actor,p_setup,p_revision,p_kind,p_provider_ref,p_reason)::text,'UTF8')),'hex');
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>s.site_id or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 if s.revision<>p_revision then raise sqlstate 'PT409';end if;
 -- Recovery does not silently rebind a legacy HP/account or an account's authentication owner.
 if not exists(select 1 from public.demo_sites d join public.customers c on c.id=d.customer_id where d.id=s.site_id and c.id=s.customer_id and c.auth_user_id=s.actor_id)then raise sqlstate '42501';end if;
 before_state:=s.state;
 if p_kind='customer'then
  if s.state not in('customer_processing','customer_unknown')or s.customer_ref is not null then raise sqlstate 'PT409';end if;
  if exists(select 1 from public.sales_setup_sessions where customer_ref=p_provider_ref and customer_id<>s.customer_id)then raise sqlstate 'PT409';end if;
  update public.sales_setup_sessions set customer_ref=p_provider_ref,state='setup_due',revision=revision+1 where id=s.id returning * into s;
 else
  if s.state not in('setup_processing','setup_unknown')or s.customer_ref is null or s.setup_ref is not null then raise sqlstate 'PT409';end if;
  if exists(select 1 from public.sales_setup_sessions where setup_ref=p_provider_ref and id<>s.id)then raise sqlstate 'PT409';end if;
  update public.sales_setup_sessions set setup_ref=p_provider_ref,state='created',revision=revision+1 where id=s.id returning * into s;
 end if;
 result:=jsonb_build_object('saved',true,'requestId',p_request,'setupSessionId',s.id,'revision',s.revision,'state',s.state,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,s.site_id,h,result);
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,s.site_id,'test_setup_reconcile_v6',p_reason,jsonb_build_object('setupSessionId',s.id,'previousState',before_state,'state',s.state,'providerObject',p_provider_ref));return result;
end;$$;
create function public.sales_setup_recovery_status_v6(p_actor uuid,p_setup uuid,p_request uuid,p_kind text,p_provider_ref text,p_reason text)
returns jsonb language plpgsql security invoker set search_path=''as $$declare s public.sales_setup_sessions;prior public.sales_actions;h text;begin
 select * into s from public.sales_setup_sessions where id=p_setup;if not found then raise sqlstate '42501';end if;
 perform public.sales_authorize_v2(p_actor,s.site_id,true);
 select * into prior from public.sales_actions where id=p_request;if not found then return null;end if;
 if prior.actor_id<>p_actor or prior.site_id<>s.site_id or prior.result->>'setupSessionId'is distinct from s.id::text then raise sqlstate 'PT409';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('setup_recovery_v6',p_actor,p_setup,(prior.result->>'revision')::bigint-1,p_kind,p_provider_ref,p_reason)::text,'UTF8')),'hex');
 if prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';
end;$$;
revoke all on function public.sales_setup_inspect_v6(uuid,uuid),public.sales_setup_reconcile_v6(uuid,uuid,bigint,text,text,text,uuid,timestamptz,uuid),public.sales_setup_recovery_status_v6(uuid,uuid,uuid,text,text,text)from public,anon,authenticated;
grant execute on function public.sales_setup_inspect_v6(uuid,uuid),public.sales_setup_reconcile_v6(uuid,uuid,bigint,text,text,text,uuid,timestamptz,uuid),public.sales_setup_recovery_status_v6(uuid,uuid,uuid,text,text,text)to service_role;
commit;
