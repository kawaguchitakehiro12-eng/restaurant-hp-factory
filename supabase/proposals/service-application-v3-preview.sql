-- Additive Preview application draft CAS. No active contract/card/email sending.
begin;
alter table public.sales_application_links add column draft_revision bigint not null default 1 check(draft_revision>=1);
create function saku_ledger_private.application_email_v3(p_actor uuid)returns text language plpgsql security definer set search_path=''as $$declare address text;begin
 select lower(email)into address from auth.users where id=p_actor and email_confirmed_at is not null;
 if address is null then raise sqlstate '42501'using message='Verified email required';end if;return address;
end;$$;
revoke all on function saku_ledger_private.application_email_v3(uuid)from public,anon,authenticated;
grant execute on function saku_ledger_private.application_email_v3(uuid)to service_role;
create function public.sales_application_draft_guard_v3()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if new.draft is distinct from old.draft and new.draft_revision<>old.draft_revision+1 then raise sqlstate 'PT409'using message='Application draft revision required';end if;return new;
end;$$;
create trigger sales_application_draft_cas_v3 before update of draft on public.sales_application_links for each row execute function public.sales_application_draft_guard_v3();
create function public.sales_application_resume_v3(p_actor uuid,p_hash text,p_draft jsonb default null,p_revision bigint default null)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare l public.sales_application_links;site public.demo_sites;account public.customers;email text;field record;begin
 if p_hash is null or p_hash!~'^[a-f0-9]{64}$'then raise sqlstate '42501';end if;
 email:=saku_ledger_private.application_email_v3(p_actor);
 select * into l from public.sales_application_links where token_hash=p_hash;if not found then raise sqlstate '42501';end if;
 select * into site from public.demo_sites where id=l.site_id for update;
 select * into l from public.sales_application_links where token_hash=p_hash for update;
 if l.revoked_at is not null or l.consumed_at is not null or l.expires_at<=clock_timestamp()or l.recipient_email<>email then raise sqlstate '42501';end if;
 if exists(select 1 from public.sales_contracts where site_id=l.site_id and state in('active','cancellation_requested'))then raise sqlstate 'PT409'using message='Already contracted';end if;
 if p_draft is not null then
  if jsonb_typeof(p_draft)<>'object'or octet_length(p_draft::text)>20000 or p_draft->>'email'is distinct from email then raise sqlstate '22023';end if;
  for field in select key,value from jsonb_each(p_draft)loop
   if field.key not in('kind','legalName','tradeName','representative','applicant','address','phone','email','invoiceName','corporateNumber','storeName','storeAddress','storePhone','domain1','domain2','domain3','domain4','domain5')or jsonb_typeof(field.value)<>'string'or length(field.value#>>'{}')>1000 then raise sqlstate '22023';end if;
  end loop;
  if p_revision is null or p_revision<>l.draft_revision then raise sqlstate 'PT409'using message='Application draft changed';end if;
 end if;
 -- Serialize account creation for the same verified actor/email across different HP links.
 perform pg_advisory_xact_lock(hashtextextended(email,0));
 select * into account from public.customers where auth_user_id=p_actor for update;
 if account.id is not null and lower(account.contact_email)<>email then raise sqlstate '42501';end if;
 if account.id is null then
  select * into account from public.customers where lower(contact_email)=email for update;
  if account.id is not null and account.auth_user_id is distinct from p_actor then raise sqlstate '42501'using message='Existing customer requires owner review';end if;
  if account.id is null then
   insert into public.customers(id,name,contact_email,auth_user_id)values('application-'||gen_random_uuid(),email,email,p_actor)returning * into account;
  end if;
 end if;
 if (l.bound_customer_id is not null and l.bound_customer_id<>account.id)or(site.customer_id is not null and site.customer_id<>account.id)then raise sqlstate '42501';end if;
 update public.demo_sites set customer_id=account.id where id=site.id and customer_id is null;
 update public.sales_application_links set bound_customer_id=account.id,draft=coalesce(p_draft,draft),draft_revision=draft_revision+case when p_draft is not null then 1 else 0 end where id=l.id returning * into l;
 return jsonb_build_object('siteId',l.site_id,'storeName',site.store_name,'expiresAt',l.expires_at,'draft',l.draft,'revision',l.draft_revision,'email',email,'contractEstablished',false);
end;$$;
create function public.sales_application_list_v3(p_actor uuid,p_site text)returns jsonb language plpgsql security invoker set search_path=''as $$begin
 if public.sales_authorize_v2(p_actor,p_site)<>'owner'then raise sqlstate '42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'email',recipient_email,'issuedAt',issued_at,'expiresAt',expires_at,'revokedAt',revoked_at,'consumedAt',consumed_at,'expired',expires_at<=clock_timestamp())order by issued_at desc)from(select * from public.sales_application_links where site_id=p_site order by issued_at desc limit 30)l),'[]');
end;$$;
revoke all on function public.sales_application_resume_v3(uuid,text,jsonb,bigint),public.sales_application_draft_guard_v3(),public.sales_application_list_v3(uuid,text)from public,anon,authenticated;
grant execute on function public.sales_application_resume_v3(uuid,text,jsonb,bigint),public.sales_application_draft_guard_v3(),public.sales_application_list_v3(uuid,text)to service_role;
commit;

