begin;
-- One statement snapshot for the approved Preview backup fixture. Authentication
-- credentials and other stores are outside the application backup payload.
create or replace function public.sales_stage5_backup_snapshot_v1(p_actor uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 with allowed as (
  select id from public.demo_sites
  where id in ('synthetic-stripe-notice-qa-20261207','synthetic-hp-customer-qa-20261206')
    and exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')
 ), contracts as (
  select c.* from public.sales_contracts c join allowed a on a.id=c.site_id
 ), invoices as (
  select i.* from public.sales_invoices i join contracts c on c.id=i.contract_id and c.site_id=i.site_id
 )
 select case when (select count(*) from allowed)=2 then jsonb_build_object(
  'snapshotAt',statement_timestamp(),
  'sites',(select jsonb_agg(to_jsonb(s) - 'initial_password' order by s.id) from public.demo_sites s join allowed a on a.id=s.id),
  'customers',(select coalesce(jsonb_agg(to_jsonb(c) - 'auth_user_id' order by c.id),'[]')
   from public.customers c where exists(select 1 from contracts k where k.customer_id=c.id)
    or exists(select 1 from public.demo_sites s join allowed a on a.id=s.id where s.customer_id=c.id)),
  'documents',(select coalesce(jsonb_agg(to_jsonb(d) order by d.id),'[]')
   from public.sales_documents d join allowed a on a.id=d.site_id),
  'storeContents',(select coalesce(jsonb_agg(to_jsonb(d) order by d.site_id),'[]') from public.store_content d join allowed a on a.id=d.site_id),
  'publishedVersions',(select coalesce(jsonb_agg(to_jsonb(v) order by v.site_id),'[]') from public.hp_published_versions v join allowed a on a.id=v.site_id),
  'imageCatalogs',(select coalesce(jsonb_agg(
   to_jsonb(i) || jsonb_build_object('document',jsonb_set(i.document,'{images}',(
    select coalesce(jsonb_agg(img.value order by img.ordinality),'[]'::jsonb)
    from jsonb_array_elements(i.document->'images') with ordinality img
    where not exists(select 1 from public.hp_image_retirement_requests_v1 r
     where r.site_id=i.site_id and r.image_id::text=img.value->>'id')
   ))) order by i.site_id),'[]') from public.hp_product_image_catalog i join allowed a on a.id=i.site_id),
  'contracts',(select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]') from contracts c),
  'contractEvidence',(select coalesce(jsonb_agg(to_jsonb(e) order by e.contract_id),'[]') from public.sales_contract_evidence e join contracts c on c.id=e.contract_id),
  'invoices',(select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]') from invoices i),
  'paymentEvents',(select coalesce(jsonb_agg(to_jsonb(e) order by e.id),'[]') from public.sales_payment_events e join invoices i on i.id=e.invoice_id),
  'paymentAttempts',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]') from public.sales_payment_attempts t join invoices i on i.id=t.invoice_id),
  'refunds',(select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]') from public.sales_refunds r join invoices i on i.id=r.invoice_id),
  'documentFiles',(select coalesce(jsonb_agg(to_jsonb(f) order by f.document_id),'[]') from public.sales_document_files f join allowed a on a.id=f.site_id where f.state='verified')
 ) end;
$$;
revoke all on function public.sales_stage5_backup_snapshot_v1(uuid) from public,anon,authenticated;
grant execute on function public.sales_stage5_backup_snapshot_v1(uuid) to service_role;
commit;
