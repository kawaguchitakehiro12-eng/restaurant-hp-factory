-- Run only against the approved Preview after the isolation migration.
-- The caller sets sakupage.qa_customer_actor to the ID of a dedicated, verified Auth user.
begin;
do $$
declare
 target constant text:='synthetic-hp-customer-qa-20261206';
 actor uuid:=current_setting('sakupage.qa_customer_actor')::uuid;
 auth_user auth.users;
 today date:=(clock_timestamp() at time zone 'Asia/Tokyo')::date;
begin
 select * into strict auth_user from auth.users where id=actor;
 if auth_user.email_confirmed_at is null or auth_user.email not like '%@example.invalid'
  or auth_user.raw_app_meta_data->>'role'='operator'
  or exists(select 1 from public.service_staff where user_id=actor)
  or exists(select 1 from public.customers where auth_user_id=actor)
  or not saku_ledger_private.is_customer_editor_fixture_v1(target)
  or not exists(select 1 from pg_trigger where tgname='customer_editor_fixture_no_invoices_v1' and tgenabled='O')
  or not exists(select 1 from pg_trigger where tgname='customer_editor_fixture_no_mail_v1' and tgenabled='O')
 then raise sqlstate '42501';end if;
 insert into public.customers(id,name,contact_email,auth_user_id)
 values(target,'顧客編集QA（架空）',auth_user.email,actor);
 insert into public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,created_at,last_updated_at)
 values(target,target,'顧客編集QA（架空）',target,'cafe','cafe','cafe','contracted','contracted','draft',target,today,today);
 insert into public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at)
 values(gen_random_uuid(),target,target,'active',today,
 '{"netYen":2980,"taxBps":1000,"taxYen":298,"grossYen":3278,"version":"isolated-ui-qa"}',
 '{"name":"架空顧客"}','{}','{}','seti_fixture_editor_only_20261206',clock_timestamp(),clock_timestamp());
 insert into public.store_content(site_id,content)
 values(target,'{"basicInfo":{"phone":"000-0000-0000","address":"架空の検証用住所","businessHours":"11:00–14:00","closedDays":"不定休"},"photos":{"hero":"/shared-fv/cafe-1.webp"},"menus":[{"id":"qa-menu","name":"架空メニュー","description":"検証用","price":"1200","imageUrl":"","visible":true,"sortOrder":0}],"topics":[]}');
end;$$;
commit;
