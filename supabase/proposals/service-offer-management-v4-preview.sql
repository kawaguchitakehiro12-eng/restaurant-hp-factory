-- Owner-only TEST offer read/revoke, additive. No content seeded or real contract enabled.
begin;
create function public.sales_offer_approve_v5(p_actor uuid,p_site text,p_offer uuid,p_version text,p_price jsonb,p_terms jsonb,p_privacy jsonb,p_reason text,p_request uuid,p_reauthenticated_at timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 -- Same parent->offer lock order as native completion; avoid FK audit insert inversion.
 perform 1 from public.demo_sites where id=p_site for update;
 return public.sales_offer_create_v4(p_actor,p_site,p_offer,p_version,p_price,p_terms,p_privacy,p_reason,p_request,p_reauthenticated_at,p_session);
end;$$;
create function public.sales_offer_read_v4(p_actor uuid,p_site text,p_offer uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 if p_offer is not null then return(select to_jsonb(o)from public.sales_contract_offers o where id=p_offer);end if;
 return coalesce((select jsonb_agg(x order by approved_at desc)from(select id,version,test_only,price,approved_at,revoked_at,approval_reason,revocation_reason from public.sales_contract_offers order by approved_at desc limit 30)x),'[]');
end;$$;
create function public.sales_offer_revoke_v4(p_actor uuid,p_site text,p_offer uuid,p_reason text,p_request uuid,p_reauthenticated_at timestamptz,p_session uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare prior public.sales_actions;h text;result jsonb;begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 perform 1 from public.demo_sites where id=p_site for update;
 perform public.sales_fresh_owner_v3(p_actor,p_site,p_reauthenticated_at,p_session);
 if p_offer is null or p_request is null or p_reason is null or length(btrim(p_reason))not between 1 and 2000 then raise sqlstate '22023';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('offer_revoke_v4',p_actor,p_site,p_offer,p_reason)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended('saku:test-offer:v4',0));
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>p_site or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 update public.sales_contract_offers set revoked_at=clock_timestamp(),revocation_reason=p_reason where id=p_offer and revoked_at is null;
 if not found then raise sqlstate 'PT409';end if;
 result:=jsonb_build_object('saved',true,'offerId',p_offer,'requestId',p_request,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,'test_offer_revoke_v4',p_reason,jsonb_build_object('offerId',p_offer));return result;
end;$$;
revoke all on function public.sales_offer_read_v4(uuid,text,uuid),public.sales_offer_revoke_v4(uuid,text,uuid,text,uuid,timestamptz,uuid),public.sales_offer_approve_v5(uuid,text,uuid,text,jsonb,jsonb,jsonb,text,uuid,timestamptz,uuid)from public,anon,authenticated;
grant execute on function public.sales_offer_read_v4(uuid,text,uuid),public.sales_offer_revoke_v4(uuid,text,uuid,text,uuid,timestamptz,uuid),public.sales_offer_approve_v5(uuid,text,uuid,text,jsonb,jsonb,jsonb,text,uuid,timestamptz,uuid)to service_role;
commit;
