-- Preview only. Server-verified Stripe TEST proofs, no provider calls or contract activation.
begin;
create table public.sales_card_bindings(
 contract_id uuid not null references public.sales_contracts(id),
 method_revision bigint not null check(method_revision>1),
 setup_ref text not null unique check(setup_ref~'^seti_[A-Za-z0-9]+$'),
 method_ref text not null check(method_ref~'^pm_[A-Za-z0-9]+$'),
 customer_ref text not null check(customer_ref~'^cus_[A-Za-z0-9]+$'),
 brand text not null check(length(brand)between 1 and 40),last4 text not null check(last4~'^[0-9]{4}$'),
 expiry_month integer not null check(expiry_month between 1 and 12),expiry_year integer not null check(expiry_year between 2000 and 9999),
 actor_id uuid not null,verified_at timestamptz not null default clock_timestamp(),
 primary key(contract_id,method_revision)
);
alter table public.sales_card_bindings enable row level security;
revoke all on public.sales_card_bindings from public,anon,authenticated;
grant select,insert on public.sales_card_bindings to service_role;
create trigger sales_card_append_only_v3 before update or delete on public.sales_card_bindings for each row execute function public.sales_append_only_v2();
create function public.sales_bind_verified_card_v3(p_actor uuid,p_contract uuid,p_revision bigint,p_setup text,p_method text,p_customer text,p_card jsonb,p_request uuid,p_mode text)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare c public.sales_contracts;site text;email text;prior public.sales_actions;h text;result jsonb;begin
 select site_id into site from public.sales_contracts where id=p_contract;
 if site is null or public.sales_authorize_v2(p_actor,site)<>'customer' or p_mode is distinct from'stripe_test'then raise sqlstate '42501';end if;
 email:=saku_ledger_private.application_email_v3(p_actor);
 if p_request is null or p_revision is null or p_setup is null or p_setup!~'^seti_[A-Za-z0-9]+$'or p_method is null or p_method!~'^pm_[A-Za-z0-9]+$'or p_customer is null or p_customer!~'^cus_[A-Za-z0-9]+$'or jsonb_typeof(p_card)is distinct from'object'or(p_card-array['brand','last4','expiryMonth','expiryYear'])<>'{}'or jsonb_typeof(p_card->'brand')is distinct from'string'or length(p_card->>'brand')not between 1 and 40 or jsonb_typeof(p_card->'last4')is distinct from'string'or coalesce(p_card->>'last4','')!~'^[0-9]{4}$'or jsonb_typeof(p_card->'expiryMonth')is distinct from'number'or coalesce(p_card->>'expiryMonth','')!~'^(0?[1-9]|1[012])$'or jsonb_typeof(p_card->'expiryYear')is distinct from'number'or coalesce(p_card->>'expiryYear','')!~'^[2-9][0-9]{3}$'then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=site for update;
 if public.sales_authorize_v2(p_actor,site)<>'customer'then raise sqlstate '42501';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('verified_card_v3',p_actor,p_contract,p_revision,p_setup,p_method,p_customer,p_card,p_mode)::text,'UTF8')),'hex');
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>site or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 select * into c from public.sales_contracts where id=p_contract for update;
 if c.revision<>p_revision then raise sqlstate 'PT409'using message='Contract revision changed';end if;
 if c.state in('ended','cancelled')or(c.ended_on is not null and clock_timestamp()>=(c.ended_on+1)::timestamp at time zone'Asia/Tokyo')then
  if not exists(select 1 from public.sales_invoices where site_id=site and saku_ledger_private.sales_balance_v2(id)>0)then raise sqlstate 'PT409'using message='No outstanding invoice';end if;
 end if;
 -- Never reuse a SetupIntent for another contract or another customer. Existing rows are historical evidence.
 if exists(select 1 from public.sales_card_bindings where setup_ref=p_setup)or exists(select 1 from public.sales_contracts where setup_ref=p_setup and id<>p_contract)or exists(select 1 from public.sales_card_bindings b join public.sales_contracts linked on linked.id=b.contract_id where b.customer_ref=p_customer and linked.customer_id<>c.customer_id)then raise sqlstate 'PT409'using message='Card proof binding conflict';end if;
 insert into public.sales_card_bindings(contract_id,method_revision,setup_ref,method_ref,customer_ref,brand,last4,expiry_month,expiry_year,actor_id)values(c.id,c.method_revision+1,p_setup,p_method,p_customer,p_card->>'brand',p_card->>'last4',(p_card->>'expiryMonth')::integer,(p_card->>'expiryYear')::integer,p_actor);
 update public.sales_contracts set setup_ref=case when state='pending'then p_setup else setup_ref end,setup_verified_at=case when state='pending'then clock_timestamp()else setup_verified_at end,email_verified_at=case when state='pending'then clock_timestamp()else email_verified_at end,method_ref=p_method,method_revision=method_revision+1,revision=revision+1 where id=c.id;
 result:=jsonb_build_object('saved',true,'replayed',false,'contractId',c.id,'revision',c.revision+1,'methodRevision',c.method_revision+1);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,site,h,result);
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,site,'verified_card_v3',jsonb_build_object('contractId',c.id,'methodRevision',c.method_revision+1,'requestId',p_request));
 return result;
end;$$;
create function public.sales_card_display_v3(p_actor uuid,p_site text)
returns jsonb language plpgsql security invoker set search_path=''as $$begin
 perform public.sales_authorize_v2(p_actor,p_site);
 return(select jsonb_build_object('brand',b.brand,'last4',b.last4,'expiryMonth',b.expiry_month,'expiryYear',b.expiry_year,'verifiedAt',b.verified_at)from(select * from public.sales_contracts where site_id=p_site order by created_at desc limit 1)c join public.sales_card_bindings b on b.contract_id=c.id and b.method_revision=c.method_revision and b.method_ref=c.method_ref);
end;$$;
revoke all on function public.sales_bind_verified_card_v3(uuid,uuid,bigint,text,text,text,jsonb,uuid,text),public.sales_card_display_v3(uuid,text)from public,anon,authenticated;
grant execute on function public.sales_bind_verified_card_v3(uuid,uuid,bigint,text,text,text,jsonb,uuid,text),public.sales_card_display_v3(uuid,text)to service_role;
commit;
