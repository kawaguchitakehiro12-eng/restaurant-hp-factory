-- Designated Preview database only. Preserve the historic global and Stage 4 scopes.
begin;

alter table public.sales_contract_offers
 drop constraint sales_contract_offers_site_scope_check,
 add constraint sales_contract_offers_site_scope_check
 check (site_scope is null or site_scope in (
  'synthetic-stripe-notice-qa-20261207', 'synthetic-stripe-stage6-qa-20261215'
 ));

do $scope$
declare
 prior_site constant text := 'synthetic-stripe-notice-qa-20261207';
 new_site constant text := 'synthetic-stripe-stage6-qa-20261215';
 target regprocedure;
 source text;
 amended text;
begin
 foreach target in array array[
  'public.sales_offer_create_v4(uuid,text,uuid,text,jsonb,jsonb,jsonb,text,uuid,timestamptz,uuid)'::regprocedure,
  'public.sales_offer_read_v4(uuid,text,uuid)'::regprocedure,
  'public.sales_offer_revoke_v4(uuid,text,uuid,text,uuid,timestamptz,uuid)'::regprocedure,
  'public.sales_application_offer_v4(uuid,uuid)'::regprocedure,
  'public.sales_setup_reserve_v5(uuid,uuid,uuid,uuid,bigint,jsonb,uuid)'::regprocedure,
  'public.sales_application_complete_v4(uuid,uuid,uuid,uuid,bigint,uuid,jsonb,text,text,uuid)'::regprocedure
 ] loop
  source := pg_get_functiondef(target::oid);
  amended := replace(source, format('p_site=%L',prior_site), format('p_site in (%L,%L)',prior_site,new_site));
  amended := replace(amended, format('l.site_id=%L',prior_site), format('l.site_id in (%L,%L)',prior_site,new_site));
  if amended = source and position(new_site in source) = 0 then
   raise exception 'Unexpected offer scope in %', target;
  end if;
  execute amended;
 end loop;

 target := 'public.sales_document_archive_claim_stage3_v1(uuid,uuid,text)'::regprocedure;
 source := pg_get_functiondef(target::oid);
 amended := replace(source, format('p_site is distinct from %L',prior_site),
  format('(p_site is null or p_site not in (%L,%L))',prior_site,new_site));
 if amended = source and position(new_site in source) = 0 then
  raise exception 'Unexpected archive scope in %', target;
 end if;
 execute amended;
end
$scope$;

commit;
