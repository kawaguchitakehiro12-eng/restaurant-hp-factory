-- Approved TEST offers only. No seeded offer, legal approval or price fallback.
begin;
create table public.sales_contract_offers(
 id uuid primary key,version text not null unique check(length(btrim(version))between 1 and 100),test_only boolean not null check(test_only),
 price jsonb not null,terms jsonb not null,privacy jsonb not null,approved_by uuid not null references public.service_staff(user_id),
 approval_reason text not null check(length(btrim(approval_reason))between 1 and 2000),approved_at timestamptz not null default clock_timestamp(),
 revoked_at timestamptz,revocation_reason text,
 check((revoked_at is null)=(revocation_reason is null))
);
create unique index sales_one_current_test_offer_v4 on public.sales_contract_offers(test_only)where revoked_at is null;
alter table public.sales_contract_offers enable row level security;
revoke all on public.sales_contract_offers from public,anon,authenticated;
grant select,insert,update on public.sales_contract_offers to service_role;
create function public.sales_offer_guard_v4()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if tg_op='DELETE'then raise sqlstate '42501';end if;
 if old.revoked_at is not null or(new.id,new.version,new.test_only,new.price,new.terms,new.privacy,new.approved_by,new.approval_reason,new.approved_at)is distinct from(old.id,old.version,old.test_only,old.price,old.terms,old.privacy,old.approved_by,old.approval_reason,old.approved_at)or new.revoked_at is null then raise sqlstate '42501';end if;return new;
end;$$;
create trigger sales_offer_immutable_v4 before update or delete on public.sales_contract_offers for each row execute function public.sales_offer_guard_v4();
create function public.sales_offer_create_v4(p_actor uuid,p_site text,p_offer uuid,p_version text,p_price jsonb,p_terms jsonb,p_privacy jsonb,p_reason text,p_request uuid,p_reauthenticated_at timestamptz,p_session uuid)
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
 update public.sales_contract_offers set revoked_at=clock_timestamp(),revocation_reason='Superseded by owner-approved test offer'where revoked_at is null;
 insert into public.sales_contract_offers(id,version,test_only,price,terms,privacy,approved_by,approval_reason)values(p_offer,p_version,true,p_price,p_terms,p_privacy,p_actor,p_reason);
 result:=jsonb_build_object('saved',true,'offerId',p_offer,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 insert into public.sales_audit(actor_id,site_id,action,reason,details)values(p_actor,p_site,'test_offer_approve_v4',p_reason,jsonb_build_object('offerId',p_offer));return result;
end;$$;
create function public.sales_application_offer_v4(p_actor uuid,p_application uuid)
returns jsonb language plpgsql security invoker set search_path=''as $$declare l public.sales_application_links;email text;begin
 email:=saku_ledger_private.application_email_v3(p_actor);
 select * into l from public.sales_application_links where id=p_application;
 if not found or l.recipient_email<>email or l.bound_customer_id is null or l.revoked_at is not null or l.consumed_at is not null or l.expires_at<=clock_timestamp()or public.sales_authorize_v2(p_actor,l.site_id)<>'customer'then raise sqlstate '42501';end if;
 return(select jsonb_build_object('id',id,'version',version,'price',price,'terms',terms,'privacy',privacy,'testOnly',true)from public.sales_contract_offers where revoked_at is null);
end;$$;
revoke all on function public.sales_offer_guard_v4(),public.sales_offer_create_v4(uuid,text,uuid,text,jsonb,jsonb,jsonb,text,uuid,timestamptz,uuid),public.sales_application_offer_v4(uuid,uuid)from public,anon,authenticated;
grant execute on function public.sales_offer_guard_v4(),public.sales_offer_create_v4(uuid,text,uuid,text,jsonb,jsonb,jsonb,text,uuid,timestamptz,uuid),public.sales_application_offer_v4(uuid,uuid)to service_role;
commit;
