// Fresh PG17 synthetic-only single-user lab. No network, cloud data or owner bootstrap.
const fs=require('fs'),path=require('path'),cp=require('child_process'),assert=require('node:assert/strict'),crypto=require('crypto');
const root=path.resolve(__dirname,'..'),base=path.resolve(root,'..'),bin=path.join(base,'pg17-lab/runtime/pgsql/bin'),lab=path.join(base,'service-ledger-pg-'+Date.now()),data=path.join(lab,'data');fs.mkdirSync(lab);
const env={SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,TMP:process.env.TMP};const tool=(name,args,input)=>cp.spawnSync(path.join(bin,name+'.exe'),args,{env,input,encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:8e6});
function sql(q,fail){const r=tool('postgres',['--single','-j','-D',data,'-c','log_error_verbosity=verbose','postgres'],q.replace(/\r?\n[ \t]*\r?\n/g,'\n')+'\n\n'),raw=r.stdout+r.stderr,err=/ERROR:|FATAL:|PANIC:/.test(raw)||r.status!==0;if(fail){assert.ok(err,'Expected rejection '+fail);if(!raw.includes(fail))fs.writeFileSync(path.join(lab,'last-error.txt'),raw);assert.ok(raw.includes(fail),'SQLSTATE '+fail);return;}if(err){fs.writeFileSync(path.join(lab,'last-error.txt'),raw);throw Error('LOCAL_SQL_'+(/ERROR:\s+([A-Z0-9]{5})/.exec(raw)?.[1]??'UNKNOWN'));}return r.stdout;}
const lit=v=>"'"+String(v).replaceAll("'","''")+"'",j=v=>lit(JSON.stringify(v))+'::jsonb',uuid=()=>crypto.randomUUID();function scalar(q){const r=sql("SELECT encode(convert_to(("+q+")::text,'UTF8'),'hex') AS payload;"),m=/payload = "([a-f0-9]*)"/.exec(r);if(!m)throw Error('UNPARSED_SQL');return Buffer.from(m[1],'hex').toString();}
const owner=uuid(),staff=uuid(),customer=uuid(),foreign=uuid(),contract=uuid(),checks=[];const price={netYen:2980,taxBps:1000,taxYen:298,grossYen:3278,version:'synthetic-v1'};
const revision=()=>Number(scalar(`SELECT revision FROM public.sales_contracts WHERE id=${lit(contract)}`));
function command(actor,action,input={},rev=null,id=uuid(),fail){return sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_ledger_command_v2(${lit(actor)},'synthetic-ledger-a',${lit(action)},${j(input)},${lit(id)},${rev===null?'NULL':rev});COMMIT;`,fail);}
function test(name,fn){fn();checks.push({name,pass:true});console.log('PASS '+name);}
try{
 assert.equal(tool('initdb',['-D',data,'-U','postgres','-A','trust','--encoding=UTF8','--no-locale']).status,0);assert.match(scalar("SELECT current_setting('server_version')"),/^17\./);
 sql(fs.readFileSync(path.join(root,'tests/postgres/bootstrap.sql'),'utf8'));sql(fs.readFileSync(path.join(root,'supabase/migrations/001_initial_schema.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-ledger-v2-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-finance-v3-preview.sql'),'utf8'));
 sql(`INSERT INTO auth.users(id,email)VALUES(${lit(owner)},'owner@example.invalid'),(${lit(staff)},'staff@example.invalid'),(${lit(customer)},'customer@example.invalid'),(${lit(foreign)},'foreign@example.invalid');INSERT INTO public.service_staff VALUES(${lit(owner)},'owner',true),(${lit(staff)},'staff',true);INSERT INTO public.customers(id,name,contact_email,auth_user_id)VALUES('synthetic-ca','Synthetic A','customer@example.invalid',${lit(customer)}),('synthetic-cb','Synthetic B','foreign@example.invalid',${lit(foreign)});INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,created_at,last_updated_at,current_staff_id)VALUES('synthetic-ledger-a','a','Synthetic A','synthetic-ledger-a','cafe','cafe','cafe','considering','demo','draft','synthetic-ca',current_date,current_date,${lit(staff)}),('synthetic-ledger-b','b','Synthetic B','synthetic-ledger-b','cafe','cafe','cafe','considering','demo','draft','synthetic-cb',current_date,current_date,NULL);`);
 test('RLS enabled and direct customer/anon access denied',()=>{assert.equal(scalar("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND (c.relname LIKE 'sales_%' OR c.relname='service_staff') AND c.relkind='r' AND NOT c.relrowsecurity"),'0');for(const role of ['anon','authenticated'])sql(`BEGIN;SET LOCAL ROLE ${role};SELECT public.sales_snapshot_v2(${lit(customer)},'synthetic-ledger-a');COMMIT;`,'42501');sql(`BEGIN;SET LOCAL ROLE service_role;INSERT INTO public.service_staff VALUES(${lit(foreign)},'staff',true);COMMIT;`,'42501');});
 test('customer and current staff scoped; owner operations rejected to both',()=>{command(customer,'snapshot');command(staff,'snapshot');command(foreign,'snapshot',{},null,uuid(),'42501');command(staff,'link_issue',{},null,uuid(),'42501');});
 const link=uuid(),token='a'.repeat(64);command(owner,'link_issue',{id:link,tokenHash:token,email:'customer@example.invalid'});
 test('application token is independent thirty days and foreign claim refused',()=>{assert.equal(scalar(`SELECT expires_at=issued_at+interval'30 days'FROM public.sales_application_links WHERE id=${lit(link)}`),'true');sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_application_resume_v2(${lit(foreign)},${lit(token)},'{}');COMMIT;`,'42501');sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_application_resume_v2(${lit(customer)},${lit(token)},'{"storeName":"Synthetic resume"}');COMMIT;`);});
 const draft={id:contract,customerId:'synthetic-ca',price,contractor:{kind:'sole',name:'Synthetic'},terms:{version:'draft-v1',text:'SYNTHETIC NOT LEGAL'},privacy:{version:'draft-v1',text:'SYNTHETIC'}};
 command(owner,'draft',draft);
 test('draft is not contract; no proof cannot activate; duplicate draft rejected',()=>{command(customer,'activate',{accepted:true},revision(),uuid(),'PT409');command(owner,'draft',{...draft,id:uuid()},null,uuid(),'PT409');});
 test('setup cannot use live/null mode, verification is customer-bound',()=>{sql(`SELECT public.sales_record_setup_v2(${lit(contract)},${lit(customer)},'seti_synthetic',true,NULL);`,'42501');sql(`SELECT public.sales_record_setup_v2(${lit(contract)},${lit(foreign)},'seti_synthetic',true,'stripe_test');`,'42501');sql(`SELECT public.sales_record_setup_v2(${lit(contract)},${lit(customer)},'seti_synthetic',true,'stripe_test');`);});
 const consents=Object.fromEntries(['monthly_price','no_initial_fee','no_proration','minimum_six_months','no_early_cancellation','minimum_total','automatic_renewal','automatic_card_payment','next_month_twentieth','arrears_policy','terms','privacy'].map(k=>[k,true]));
 const activation={accepted:true,termsVersion:'draft-v1',consents,context:{ip:'192.0.2.1',userAgent:'synthetic-test'}};command(customer,'activate',activation,revision());
 test('activation evidence immutable and application token consumed',()=>{assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(contract)}`),'active');assert.equal(scalar(`SELECT count(*) FROM public.sales_contract_evidence WHERE contract_id=${lit(contract)}`),'1');sql(`BEGIN;SET LOCAL ROLE service_role;UPDATE public.sales_contract_evidence SET document='{}';COMMIT;`,'42501');sql(`SELECT public.sales_application_resume_v2(${lit(customer)},${lit(token)},NULL);`,'42501');sql(`BEGIN;SET LOCAL ROLE service_role;UPDATE public.sales_contracts SET price='{}'WHERE id=${lit(contract)};COMMIT;`,'42501');});
 test('first six months reject cancellation; request replay and collision safe',()=>{command(customer,'cancel',{},revision(),uuid(),'PT409');const id=uuid();command(owner,'assign',{staffId:owner},null,id);command(owner,'assign',{staffId:owner},null,id);command(owner,'assign',{staffId:staff},null,id,'PT409');command(staff,'snapshot',{},null,uuid(),'42501');});
 test('exceptional cancellation is owner-only and retains evidence',()=>{command(customer,'exception_cancel',{reason:'bad',category:'mistake'},revision(),uuid(),'42501');command(owner,'exception_cancel',{reason:'Synthetic mistaken application',category:'mistake'},revision());assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(contract)}`),'cancelled');assert.equal(scalar('SELECT count(*) FROM public.sales_contract_evidence'),'1');});

 const aged=uuid(),invoiceId=uuid();
 sql(`INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)VALUES(${lit(aged)},'synthetic-ledger-a','synthetic-ca','active','2025-01-15',${j(price)},'{}','{}','{}','seti_aged',now(),now(),${lit(owner)});`);
 const agedRev=()=>Number(scalar(`SELECT revision FROM public.sales_contracts WHERE id=${lit(aged)}`));
 test('completed month invoice unique, CAS and minimum term historical snapshot retained',()=>{command(owner,'issue',{id:invoiceId,period:'2025-01-01'},agedRev());command(owner,'issue',{id:uuid(),period:'2025-01-01'},agedRev(),uuid(),'23505');command(customer,'cancel',{},0,uuid(),'PT409');assert.equal(scalar(`SELECT due_on FROM public.sales_invoices WHERE id=${lit(invoiceId)}`),'2025-02-20');});
 const request=uuid();
 test('pending reservation serializes charges and rejects foreign customer',()=>{sql(`SELECT public.sales_request_payment_v2(${lit(foreign)},${lit(invoiceId)},'customer',${lit(uuid())},1);`,'42501');sql(`SELECT public.sales_request_payment_v2(${lit(owner)},${lit(invoiceId)},'manual',${lit(request)},1);`);sql(`SELECT public.sales_request_payment_v2(${lit(owner)},${lit(invoiceId)},'manual',${lit(request)},1);`);sql(`SELECT public.sales_request_payment_v2(${lit(owner)},${lit(invoiceId)},'manual',${lit(uuid())},2);`,'PT409');});
 test('verified result exact amount/currency, repeated events never double settle',()=>{sql(`SELECT public.sales_record_payment_v2(${lit(request)},'evt_local1','pi_local1',true,true,1,'jpy');`,'PT409');sql(`SELECT public.sales_record_payment_v2(${lit(request)},'evt_local1','pi_local1',true,true,3278,'usd');`,'22023');for(const event of ['evt_local1','evt_local1','evt_local2'])sql(`SELECT public.sales_record_payment_v2(${lit(request)},${lit(event)},'pi_local1',true,true,3278,'jpy');`);assert.equal(scalar(`SELECT paid_yen FROM public.sales_invoices WHERE id=${lit(invoiceId)}`),'3278');sql(`UPDATE public.sales_payment_events SET amount_yen=0;`,'42501');});
 const failedInvoice=uuid(),failedAttempt=uuid();
 sql(`INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on)VALUES(${lit(failedInvoice)},${lit(aged)},'synthetic-ledger-a','2025-02-01',${j(price)},'2025-03-20');INSERT INTO public.sales_payment_attempts(id,actor_id,invoice_id,sequence,kind,state,amount_yen,method_revision,idempotency_key)VALUES(${lit(failedAttempt)},${lit(owner)},${lit(failedInvoice)},1,'retry_1','pending',3278,1,'synthetic-retry');`);
 test('25th failure is not formal arrears; final definitive failure is',()=>{sql(`SELECT public.sales_record_payment_v2(${lit(failedAttempt)},'evt_failure1','pi_failure1',false,true,3278,'jpy');`);assert.equal(scalar(`SELECT arrears_confirmed_at IS NULL FROM public.sales_invoices WHERE id=${lit(failedInvoice)}`),'true');const final=uuid();sql(`INSERT INTO public.sales_payment_attempts(id,actor_id,invoice_id,sequence,kind,state,amount_yen,method_revision,idempotency_key)VALUES(${lit(final)},${lit(owner)},${lit(failedInvoice)},2,'retry_2','unknown',3278,1,'synthetic-final');`);assert.equal(scalar(`SELECT arrears_confirmed_at IS NULL FROM public.sales_invoices WHERE id=${lit(failedInvoice)}`),'true');sql(`SELECT public.sales_record_payment_v2(${lit(final)},'evt_final','pi_final',false,false,3278,'jpy');`);assert.equal(scalar(`SELECT arrears_confirmed_at IS NOT NULL FROM public.sales_invoices WHERE id=${lit(failedInvoice)}`),'true');});
 sql(`INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on,arrears_confirmed_at)SELECT gen_random_uuid(),${lit(aged)},'synthetic-ledger-a',d,${j(price)},(d+interval'1 month 19 days')::date,now() FROM generate_series('2025-03-01'::date,'2025-07-01'::date,interval'1 month')d;`);

 test('stop only three-to-five debts, both channels and seven days required',()=>{const id=uuid();command(owner,'notice',{id,kind:'suspend',reason:'Synthetic'},agedRev(),uuid(),'PT409');sql(`UPDATE public.sales_invoices SET paid_yen=3278 WHERE contract_id=${lit(aged)}AND period='2025-07-01';`);command(owner,'notice',{id,kind:'suspend',reason:'Synthetic'},agedRev());sql(`SELECT public.sales_notice_delivered_v2(${lit(id)},'synthetic-delivery');`);command(owner,'suspend',{noticeId:id,reason:'Synthetic'},agedRev(),uuid(),'PT409');sql(`UPDATE public.sales_notices SET email_sent_at=now()-interval'8 days',portal_published_at=now()-interval'8 days'WHERE id=${lit(id)};`);command(owner,'suspend',{noticeId:id,reason:'Synthetic'},agedRev());assert.equal(scalar("SELECT publish_status FROM public.demo_sites WHERE id='synthetic-ledger-a'"),'suspended');sql(`UPDATE public.sales_invoices SET paid_yen=0 WHERE contract_id=${lit(aged)}AND period='2025-07-01';`);sql(`UPDATE public.sales_invoices SET price='{}'WHERE id=${lit(invoiceId)};`,'42501');});
 const notice=uuid();
 test('force end requires both notice channels and fourteen day grace',()=>{command(owner,'notice',{id:notice,kind:'force_end',reason:'Synthetic audit'},agedRev());command(owner,'force_end',{noticeId:notice,reason:'Synthetic audit'},agedRev(),uuid(),'PT409');sql(`SELECT public.sales_notice_delivered_v2(${lit(notice)},'synthetic-delivery');`);command(owner,'force_end',{noticeId:notice,reason:'Synthetic audit'},agedRev(),uuid(),'PT409');sql(`UPDATE public.sales_notices SET email_sent_at=now()-interval'15 days',portal_published_at=now()-interval'15 days' WHERE id=${lit(notice)};`);command(owner,'force_end',{noticeId:notice,reason:'Synthetic audit'},agedRev());assert.equal(scalar(`SELECT end_kind FROM public.sales_contracts WHERE id=${lit(aged)}`),'forced');});
 test('payment after decision does not revive contract; only owner can withdraw',()=>{sql(`UPDATE public.sales_invoices SET paid_yen=3278 WHERE contract_id=${lit(aged)};`);assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(aged)}`),'cancellation_requested');command(customer,'force_withdraw',{reason:'Synthetic'},agedRev(),uuid(),'42501');command(owner,'force_withdraw',{reason:'Synthetic owner decision'},agedRev());assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(aged)}`),'active');});


 test('legacy HP account rebinding never reveals previous customer ledger',()=>{sql("UPDATE public.demo_sites SET customer_id='synthetic-cb'WHERE id='synthetic-ledger-a';");command(foreign,'snapshot',{},null,uuid(),'42501');sql("UPDATE public.demo_sites SET customer_id='synthetic-ca'WHERE id='synthetic-ledger-a';");});

 test('incremental A hardening compiles against prior trigger inventory',()=>{sql('DROP TRIGGER sales_invoice_snapshot_v2 ON public.sales_invoices;DROP FUNCTION public.sales_invoice_snapshot_guard_v2();');sql(fs.readFileSync(path.join(root,'supabase/proposals/service-ledger-v2-preview-hardening.sql'),'utf8'));sql(`UPDATE public.sales_invoices SET price='{}'WHERE id=${lit(invoiceId)};`,'42501');});

 const payEvent=scalar(`SELECT id FROM public.sales_payment_events WHERE invoice_id=${lit(invoiceId)}AND kind='payment_succeeded'`),refundId=uuid(),session=uuid();
 const invoiceRev=()=>Number(scalar(`SELECT revision FROM public.sales_invoices WHERE id=${lit(invoiceId)}`));
 function refund(id,amount,rev=invoiceRev(),fail){return sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_request_refund_v3(${lit(owner)},'synthetic-ledger-a',${lit(invoiceId)},${lit(payEvent)},${amount},'Synthetic refund',${lit(id)},${rev},clock_timestamp(),${lit(session)});COMMIT;`,fail);}
 test('refund requires fresh owner and reserves money without crediting before success',()=>{sql(`SELECT public.sales_request_refund_v3(${lit(customer)},'synthetic-ledger-a',${lit(invoiceId)},${lit(payEvent)},500,'Synthetic',${lit(uuid())},${invoiceRev()},clock_timestamp(),${lit(session)});`,'42501');sql(`SELECT public.sales_request_refund_v3(${lit(owner)},'synthetic-ledger-a',${lit(invoiceId)},${lit(payEvent)},500,'Synthetic',${lit(uuid())},${invoiceRev()},now()-interval'6 minutes',${lit(session)});`,'42501');const rev=invoiceRev();refund(refundId,500,rev);refund(refundId,500,rev);refund(uuid(),3000,invoiceRev(),'PT409');sql(`SELECT public.sales_refund_result_v3(${lit(refundId)},'evt_refundpending','re_local1','pending',500,'jpy');`);assert.equal(scalar(`SELECT refunded_yen FROM public.sales_invoices WHERE id=${lit(invoiceId)}`),'0');});
 test('successful partial/full refund pairs debt credit, duplicate events do not add debt',()=>{for(const event of ['evt_refundsuccess','evt_refundsuccess','evt_refundduplicate'])sql(`SELECT public.sales_refund_result_v3(${lit(refundId)},${lit(event)},'re_local1','succeeded',500,'jpy');`);assert.equal(scalar(`SELECT refunded_yen||':'||credited_yen||':'||saku_ledger_private.sales_balance_v2(id)FROM public.sales_invoices WHERE id=${lit(invoiceId)}`),'500:500:0');const final=uuid();refund(final,2778);sql(`SELECT public.sales_refund_result_v3(${lit(final)},'evt_refundfull','re_local2','succeeded',2778,'jpy');`);assert.equal(scalar(`SELECT refunded_yen||':'||credited_yen||':'||saku_ledger_private.sales_balance_v2(id)FROM public.sales_invoices WHERE id=${lit(invoiceId)}`),'3278:3278:0');refund(uuid(),1,invoiceRev(),'PT409');sql(`SELECT public.sales_request_payment_v2(${lit(owner)},${lit(invoiceId)},'manual',${lit(uuid())},${invoiceRev()});`,'PT409');});
 test('unpaid invoice credit/void have separate immutable correction records',()=>{sql(`UPDATE public.sales_invoices SET paid_yen=0 WHERE id=${lit(failedInvoice)};`);const rev=Number(scalar(`SELECT revision FROM public.sales_invoices WHERE id=${lit(failedInvoice)}`));sql(`SELECT public.sales_adjust_invoice_v3(${lit(owner)},'synthetic-ledger-a',${lit(failedInvoice)},'credit',1000,'Synthetic correction',${lit(uuid())},${rev},clock_timestamp(),${lit(session)});`);assert.equal(scalar(`SELECT saku_ledger_private.sales_balance_v2(${lit(failedInvoice)})`),'2278');sql(`SELECT public.sales_adjust_invoice_v3(${lit(owner)},'synthetic-ledger-a',${lit(failedInvoice)},'void',NULL,'Synthetic cancellation',${lit(uuid())},${rev+1},clock_timestamp(),${lit(session)});`);assert.equal(scalar(`SELECT state FROM public.sales_invoices WHERE id=${lit(failedInvoice)}`),'void');assert.ok(Number(scalar("SELECT count(*)FROM public.sales_documents WHERE kind='credit_note'"))>0);assert.ok(Number(scalar("SELECT count(*)FROM public.sales_documents WHERE kind='invoice_cancellation'"))>0);sql("UPDATE public.sales_documents SET document='{}';",'42501');sql(`SELECT public.sales_document_get_v3(${lit(foreign)},'synthetic-ledger-a',(SELECT id FROM public.sales_documents LIMIT 1));`,'42501');assert.equal(scalar("SELECT count(*)FROM public.sales_documents WHERE sha256<>encode(sha256(convert_to(canonical,'UTF8')),'hex')"),'0');});
 test('B local-only catalog DDL compiles; reservation CAS, ownership and retention enforced',()=>{sql(fs.readFileSync(path.join(root,'supabase/proposals/hp-product-image-catalog-v2.LOCAL.sql'),'utf8'));const image={id:'local-image',fingerprint:'a'.repeat(64),state:'reserved',variants:['pc','mobile','thumb'].map((name,index)=>({id:'local-'+index,key:'sites/synthetic-ledger-a/local-'+index+'.webp',name,width:100,height:100,bytes:200,hash:'b'.repeat(64)}))},doc={revision:1,images:[image]};sql(`SELECT public.hp_image_catalog_v2(${lit(owner)},'synthetic-ledger-a',0,${j(doc)});`);sql(`SELECT public.hp_image_catalog_v2(${lit(owner)},'synthetic-ledger-a',0,${j(doc)});`,'PT409');sql(`SELECT public.hp_image_catalog_v2(${lit(foreign)},'synthetic-ledger-a',NULL,NULL);`,'42501');sql(`SELECT public.hp_image_catalog_v2(${lit(owner)},'synthetic-ledger-a',1,'{"revision":2,"images":[]}');`,'PT409');const corrupt=structuredClone(doc);corrupt.revision=2;corrupt.images[0].variants[0].key='sites/foreign/key.webp';sql(`SELECT public.hp_image_catalog_v2(${lit(owner)},'synthetic-ledger-a',1,${j(corrupt)});`,'22023');doc.revision=2;doc.images[0].state='ready';sql(`SELECT public.hp_image_catalog_v2(${lit(owner)},'synthetic-ledger-a',1,${j(doc)});`);});
 test('B product CAS retains unchanged legacy content and blocks old writer data loss',()=>{sql(`INSERT INTO public.store_content(site_id,content,updated_at)VALUES('synthetic-ledger-a','{"basicInfo":{"storeName":"Synthetic retained"},"menus":[],"topics":[]}',now());`);const stamp=scalar("SELECT updated_at FROM public.store_content WHERE site_id='synthetic-ledger-a'"),product={version:1,visibility:{},chef:{},categories:[],recommendedIds:[],menuDetails:{},newsDetails:{},heroPhotos:[],conceptPhotos:[],spacePhotos:[]};sql(`SELECT public.save_hp_product_v2(${lit(owner)},'synthetic-ledger-a',${lit(stamp)},${j(product)});`);assert.equal(scalar("SELECT content#>>'{basicInfo,storeName}'FROM public.store_content WHERE site_id='synthetic-ledger-a'"),'Synthetic retained');sql(`SELECT public.save_hp_product_v2(${lit(owner)},'synthetic-ledger-a',${lit(stamp)},${j(product)});`,'PT409');sql("UPDATE public.store_content SET content=content-'product'WHERE site_id='synthetic-ledger-a';",'PT409');});

 test('product-aware delta RPC preserves unrelated groups and rejects stale/foreign writes',()=>{sql(fs.readFileSync(path.join(root,'supabase/proposals/operator-delta-save-v2.sql'),'utf8'));sql("UPDATE public.store_content SET content=content||'{\"photos\":{}}'::jsonb WHERE site_id='synthetic-ledger-a';UPDATE public.demo_sites SET publish_status='draft',site_contract_status='contracted'WHERE id='synthetic-ledger-a';");sql(fs.readFileSync(path.join(root,'supabase/proposals/hp-product-content-v3-preview.sql'),'utf8'));const stamp=scalar("SELECT updated_at FROM public.store_content WHERE site_id='synthetic-ledger-a'"),menus=[{id:'synthetic-menu',name:'Synthetic dish',price:'1200',description:'Synthetic',imageUrl:'',visible:true,sortOrder:0}],patch={menus:{value:menus}};sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.save_hp_content_delta_v3(${lit(customer)},'synthetic-ledger-a',${lit(stamp)},'{}',${j(patch)});COMMIT;`);assert.equal(scalar("SELECT jsonb_array_length(content->'menus')FROM public.store_content WHERE site_id='synthetic-ledger-a'"),'1');assert.equal(scalar("SELECT content#>>'{basicInfo,storeName}'FROM public.store_content WHERE site_id='synthetic-ledger-a'"),'Synthetic retained');sql(`SELECT public.save_hp_content_delta_v3(${lit(customer)},'synthetic-ledger-a',${lit(stamp)},'{}',${j(patch)});`,'PT409');sql(`SELECT public.save_hp_content_delta_v3(${lit(foreign)},'synthetic-ledger-a',now(),'{}',${j(patch)});`,'42501');});
 sql('ALTER TABLE auth.users ADD COLUMN email_confirmed_at timestamptz;');
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-application-v3-preview.sql'),'utf8'));
 const applicant=uuid(),unverified=uuid(),appLink=uuid(),appHash='d'.repeat(64),appSite='synthetic-application-a';
 sql(`INSERT INTO auth.users(id,email,email_confirmed_at)VALUES(${lit(applicant)},'applicant@example.invalid',now()),(${lit(unverified)},'unverified@example.invalid',NULL);UPDATE auth.users SET email_confirmed_at=now()WHERE id=${lit(foreign)};INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,created_at,last_updated_at,current_staff_id)VALUES('${appSite}','app-store','Synthetic application','${appSite}','cafe','cafe','cafe','considering','demo','draft',current_date,current_date,${lit(owner)});`);
 function appIssue(id,hash,email,site=appSite){return sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_ledger_command_v2(${lit(owner)},${lit(site)},'link_issue',${j({id,tokenHash:hash,email})},${lit(uuid())},1);COMMIT;`);}
 function appResume(actor=applicant,hash=appHash,draft=null,rev=null,fail){return sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_application_resume_v3(${lit(actor)},${lit(hash)},${draft===null?'NULL':j(draft)},${rev===null?'NULL':rev});COMMIT;`,fail);}
 appIssue(appLink,appHash,'applicant@example.invalid');
 test('applicationV3 recipient/email proof and private helper privileges deny unverified and foreign actors',()=>{appResume(unverified,appHash,null,null,'42501');appResume(foreign,appHash,null,null,'42501');for(const role of ['anon','authenticated'])sql(`BEGIN;SET LOCAL ROLE ${role};SELECT public.sales_application_resume_v3(${lit(applicant)},${lit(appHash)});COMMIT;`,'42501');sql(`BEGIN;SET LOCAL ROLE authenticated;SELECT saku_ledger_private.application_email_v3(${lit(applicant)});COMMIT;`,'42501');});
 test('applicationV3 creates one verified customer binding without forming a contract or publishing',()=>{appResume();appResume();assert.equal(scalar(`SELECT count(*)FROM public.customers WHERE auth_user_id=${lit(applicant)}`),'1');assert.equal(scalar(`SELECT site_contract_status||':'||publish_status FROM public.demo_sites WHERE id='${appSite}'`),'demo:draft');assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id='${appSite}'`),'0');assert.equal(scalar(`SELECT expires_at=issued_at+interval'30 days'FROM public.sales_application_links WHERE id=${lit(appLink)}`),'true');});
 const appDraft={kind:'sole',email:'applicant@example.invalid',tradeName:'Synthetic application',domain4:'synthetic-d.com',domain5:'synthetic-e.com'};
 test('applicationV3 CAS saves domain4/5, preserves identity and rejects stale/legacy overwrite',()=>{appResume(applicant,appHash,appDraft,1);assert.equal(scalar(`SELECT draft_revision FROM public.sales_application_links WHERE id=${lit(appLink)}`),'2');assert.equal(scalar(`SELECT draft->>'domain5'FROM public.sales_application_links WHERE id=${lit(appLink)}`),'synthetic-e.com');appResume(applicant,appHash,appDraft,1,'PT409');appResume(applicant,appHash,{...appDraft,email:'foreign@example.invalid'},2,'22023');appResume(applicant,appHash,{...appDraft,cardNumber:'never-real'},2,'22023');sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_application_resume_v2(${lit(applicant)},${lit(appHash)},'{"storeName":"legacy overwrite"}');COMMIT;`,'PT409');});
 test('applicationV3 list is owner-only and hides token hashes; consumed/revoked/expired links cannot resume',()=>{sql(`SELECT public.sales_application_list_v3(${lit(applicant)},'${appSite}');`,'42501');assert.ok(!scalar(`SELECT public.sales_application_list_v3(${lit(owner)},'${appSite}')`).includes(appHash));const nextLink=uuid(),nextHash='e'.repeat(64);appIssue(nextLink,nextHash,'applicant@example.invalid');appResume(applicant,appHash,null,null,'42501');sql(`UPDATE public.sales_application_links SET consumed_at=now()WHERE id=${lit(nextLink)};`);appResume(applicant,nextHash,null,null,'42501');const expired=uuid(),expiredHash='f'.repeat(64);appIssue(expired,expiredHash,'applicant@example.invalid');sql(`UPDATE public.sales_application_links SET issued_at=now()-interval'31 days',expires_at=now()-interval'1 day'WHERE id=${lit(expired)};`);appResume(applicant,expiredHash,null,null,'42501');});
 test('applicationV3 allows another HP for same account and refuses cross-customer HP reassignment',()=>{appIssue(uuid(),'1'.repeat(64),'applicant@example.invalid','synthetic-ledger-b');appResume(applicant,'1'.repeat(64),null,null,'42501');const second='synthetic-application-b';sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,created_at,last_updated_at,current_staff_id)VALUES('${second}','app-store-b','Synthetic second','${second}','cafe','cafe','cafe','considering','demo','draft',current_date,current_date,${lit(owner)});`);appIssue(uuid(),'2'.repeat(64),'applicant@example.invalid',second);appResume(applicant,'2'.repeat(64));assert.equal(scalar(`SELECT count(distinct customer_id)FROM public.demo_sites WHERE id IN('${appSite}','${second}')`),'1');assert.equal(scalar(`SELECT count(*)FROM public.customers WHERE auth_user_id=${lit(applicant)}`),'1');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-portal-v3-preview.sql'),'utf8'));
 const portalContract=uuid(),portalOldContract=uuid();
 sql(`INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at)SELECT ${lit(portalContract)},id,customer_id,'active',current_date,${j(price)},'{}','{"version":"synthetic"}','{}','seti_portalcurrent',now(),now()FROM public.demo_sites WHERE id='${appSite}';INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at)SELECT ${lit(portalOldContract)},id,customer_id,'active',(date_trunc('month',current_date)-interval'6 months')::date,${j(price)},'{}','{"version":"synthetic"}','{}','seti_portalolder',now(),now()FROM public.demo_sites WHERE id='synthetic-application-b';`);
 function portal(actor,site,action,id,rev,request=uuid(),reason='',fail){return sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_customer_command_v3(${lit(actor)},${lit(site)},${lit(action)},${j({contractId:id,...(reason?{reason}:{})})},${lit(request)},${rev});COMMIT;`,fail);}
 test('canonical portal reminder/withdraw is own-customer-only, CAS and same-contract identity pinned',()=>{portal(owner,appSite,'reminder',portalContract,1,uuid(),'','42501');portal(foreign,appSite,'reminder',portalContract,1,uuid(),'','42501');portal(applicant,appSite,'reminder',uuid(),1,uuid(),'','PT409');const request=uuid();portal(applicant,appSite,'reminder',portalContract,1,request);portal(applicant,appSite,'reminder',portalContract,1,request);assert.equal(scalar(`SELECT revision FROM public.sales_contracts WHERE id=${lit(portalContract)}`),'2');assert.equal(scalar(`SELECT reminder_on IS NOT NULL FROM public.sales_contracts WHERE id=${lit(portalContract)}`),'true');const off=uuid();portal(applicant,appSite,'reminder_off',portalContract,2,off);portal(applicant,appSite,'reminder_off',portalContract,2,off);assert.equal(scalar(`SELECT reminder_on IS NULL AND revision=3 FROM public.sales_contracts WHERE id=${lit(portalContract)}`),'true');portal(applicant,appSite,'cancel',portalContract,3,uuid(),'','PT409');});
 test('canonical customer cancel reason is permanent once, withdrawal preserves same contract and ended change denied',()=>{const site='synthetic-application-b',request=uuid();portal(applicant,site,'cancel',portalOldContract,1,request,'Synthetic owner supplied reason');portal(applicant,site,'cancel',portalOldContract,1,request,'Synthetic owner supplied reason');assert.equal(scalar(`SELECT count(*)FROM public.sales_audit WHERE action='cancel_reason'AND reason='Synthetic owner supplied reason'`),'1');assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(portalOldContract)}`),'cancellation_requested');portal(applicant,site,'withdraw',portalOldContract,2);assert.equal(scalar(`SELECT state||':'||revision FROM public.sales_contracts WHERE id=${lit(portalOldContract)}`),'active:3');sql(`UPDATE public.sales_contracts SET state='ended',ended_on=current_date-1 WHERE id=${lit(portalOldContract)};`);portal(applicant,site,'withdraw',portalOldContract,3,uuid(),'','PT409');});
 test('document metadata keyset list preserves scoped history without returning full payload, rejects direct roles',()=>{for(const role of ['anon','authenticated'])sql(`BEGIN;SET LOCAL ROLE ${role};SELECT public.sales_document_list_v3(${lit(owner)},'synthetic-ledger-a');COMMIT;`,'42501');sql(`SELECT public.sales_document_list_v3(${lit(foreign)},'synthetic-ledger-a');`,'42501');const first=JSON.parse(scalar(`SELECT public.sales_document_list_v3(${lit(owner)},'synthetic-ledger-a',1)`));assert.equal(first.documents.length,1);assert.ok(first.next);assert.deepEqual(Object.keys(first.documents[0]).sort(),['created_at','id','kind','number','sha256']);const second=JSON.parse(scalar(`SELECT public.sales_document_list_v3(${lit(owner)},'synthetic-ledger-a',1,${lit(first.next.before)},${lit(first.next.id)})`));assert.notEqual(first.documents[0].id,second.documents[0].id);sql(`SELECT public.sales_document_list_v3(${lit(owner)},'synthetic-ledger-a',51);`,'22023');sql(`SELECT public.sales_document_list_v3(${lit(owner)},'synthetic-ledger-a',1,now(),NULL);`,'22023');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-card-v3-preview.sql'),'utf8'));
 const cardRequest=uuid(),card={brand:'visa',last4:'4242',expiryMonth:12,expiryYear:2030},cardRev=()=>Number(scalar(`SELECT revision FROM public.sales_contracts WHERE id=${lit(portalContract)}`));
 const bind=(actor,rev,request=uuid(),setup='seti_syntheticV3',method='pm_syntheticV3',customerRef='cus_syntheticV3',value=card,mode='stripe_test',fail)=>sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_bind_verified_card_v3(${lit(actor)},${lit(portalContract)},${rev},${lit(setup)},${lit(method)},${lit(customerRef)},${j(value)},${lit(request)},${lit(mode)});COMMIT;`,fail);
 test('verified card stores payment method separately from setup, replays exactly and never charges or activates',()=>{const rev=cardRev(),events=scalar('SELECT count(*)FROM public.sales_payment_events');bind(applicant,rev,cardRequest);bind(applicant,rev,cardRequest);assert.equal(scalar(`SELECT method_ref FROM public.sales_contracts WHERE id=${lit(portalContract)}`),'pm_syntheticV3');assert.equal(scalar('SELECT count(*)FROM public.sales_card_bindings'),'1');assert.equal(scalar('SELECT count(*)FROM public.sales_payment_events'),events);assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(portalContract)}`),'active');bind(applicant,rev,uuid(),'seti_secondV3','pm_secondV3','cus_syntheticV3',card,'stripe_test','PT409');});
 test('card binding enforces customer actor, test mode, strict masked-only fields and immutable history',()=>{bind(foreign,cardRev(),uuid(),'seti_otherV3','pm_otherV3','cus_otherV3',card,'stripe_test','42501');bind(owner,cardRev(),uuid(),'seti_otherV3','pm_otherV3','cus_otherV3',card,'stripe_test','42501');bind(applicant,cardRev(),uuid(),'seti_otherV3','pm_otherV3','cus_otherV3',card,'live','42501');bind(applicant,cardRev(),uuid(),'seti_otherV3','pm_otherV3','cus_otherV3',{...card,number:'never-accept'},'stripe_test','22023');sql('BEGIN;SET LOCAL ROLE authenticated;SELECT * FROM public.sales_card_bindings;COMMIT;','42501');sql('BEGIN;SET LOCAL ROLE service_role;DELETE FROM public.sales_card_bindings;COMMIT;','42501');bind(applicant,cardRev(),uuid(),'seti_syntheticV3','pm_otherV3','cus_syntheticV3',card,'stripe_test','PT409');});
 test('card display exposes masked fields only and refuses stale legacy writer binding',()=>{const displayed=JSON.parse(scalar(`SELECT public.sales_card_display_v3(${lit(applicant)},${lit(appSite)})`));assert.deepEqual(Object.keys(displayed).sort(),['brand','expiryMonth','expiryYear','last4','verifiedAt']);sql(`SELECT public.sales_card_display_v3(${lit(foreign)},${lit(appSite)});`,'42501');sql(`SELECT public.sales_record_card_change_v2(${lit(applicant)},${lit(portalContract)},'seti_legacyChange','stripe_test');`);assert.equal(scalar(`SELECT public.sales_card_display_v3(${lit(applicant)},${lit(appSite)})IS NULL`),'true');assert.equal(scalar('SELECT count(*)FROM public.sales_card_bindings'),'1');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-setup-v4-preview.sql'),'utf8'));
 const setupSite='synthetic-stripe-setup-a',setupSite2='synthetic-stripe-setup-b',setupLink=uuid(),setupLink2=uuid(),setupSession=uuid(),setupSession2=uuid();
 for(const site of [setupSite,setupSite2])sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,created_at,last_updated_at,current_staff_id)VALUES(${lit(site)},${lit(site)},'Synthetic setup',${lit(site)},'cafe','cafe','cafe','considering','demo','draft',current_date,current_date,${lit(owner)});`);
 appIssue(setupLink,'6'.repeat(64),'applicant@example.invalid',setupSite);appIssue(setupLink2,'7'.repeat(64),'applicant@example.invalid',setupSite2);
 for(const hash of ['6'.repeat(64),'7'.repeat(64)])sql(`SELECT public.sales_application_resume_v3(${lit(applicant)},${lit(hash)});`);
 const setupRevision=()=>Number(scalar(`SELECT revision FROM public.sales_setup_sessions WHERE id=${lit(setupSession)}`));
 const setupCommand=(action,data={},revision=null,request=uuid(),fail,actor=applicant,application=setupLink,session=setupSession)=>sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_setup_command_v4(${lit(actor)},${lit(application)},${lit(session)},${lit(action)},${j(data)},${revision===null?'NULL':revision},${lit(request)});COMMIT;`,fail);
 test('setup reserves before dispatch, serializes account creation and blocks foreign/direct callers',()=>{setupCommand('reserve',{},null,uuid(),'42501',foreign);sql(`BEGIN;SET LOCAL ROLE authenticated;SELECT public.sales_setup_command_v4(${lit(applicant)},${lit(setupLink)},${lit(setupSession)},'reserve');COMMIT;`,'42501');setupCommand('reserve');assert.equal(scalar(`SELECT state FROM public.sales_setup_sessions WHERE id=${lit(setupSession)}`),'customer_due');setupCommand('reserve',{},null,uuid(),'PT409',applicant,setupLink2,setupSession2);});
 test('setup claim has permanent receipt and unknown result cannot be redispatched',()=>{const rev=setupRevision(),request=uuid();setupCommand('claim_customer',{},rev,request);setupCommand('claim_customer',{},rev,request);assert.equal(setupRevision(),rev+1);setupCommand('claim_customer',{},setupRevision(),uuid(),'PT409');setupCommand('customer_unknown',{},setupRevision());setupCommand('claim_customer',{},setupRevision(),uuid(),'PT409');setupCommand('customer_ok',{customerId:'cus_setupV4'},setupRevision());assert.equal(scalar(`SELECT state FROM public.sales_setup_sessions WHERE id=${lit(setupSession)}`),'setup_due');});
 test('setup creation and verification bind exact identifiers, preserve proof, and do not activate or charge',()=>{setupCommand('claim_setup',{},setupRevision());setupCommand('setup_unknown',{},setupRevision());setupCommand('claim_setup',{},setupRevision(),uuid(),'PT409');setupCommand('setup_ok',{setupId:'seti_setupV4'},setupRevision());setupCommand('verified',{methodId:'seti_wrong',card},setupRevision(),uuid(),'22023');setupCommand('verified',{methodId:'pm_setupV4',card:{...card,cvc:'deny'}},setupRevision(),uuid(),'22023');setupCommand('verified',{methodId:'pm_setupV4',card},setupRevision());assert.equal(scalar(`SELECT state FROM public.sales_setup_sessions WHERE id=${lit(setupSession)}`),'verified');assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id=${lit(setupSite)}`),'0');assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(setupSite)}`),'draft');sql(`BEGIN;SET LOCAL ROLE service_role;UPDATE public.sales_setup_sessions SET revision=revision+1 WHERE id=${lit(setupSession)};COMMIT;`,'PT409');});
 test('second HP reuses only same-account provider customer and revoked application cannot resume setup',()=>{setupCommand('reserve',{},null,uuid(),undefined,applicant,setupLink2,setupSession2);assert.equal(scalar(`SELECT customer_ref FROM public.sales_setup_sessions WHERE id=${lit(setupSession2)}`),'cus_setupV4');assert.equal(scalar(`SELECT state FROM public.sales_setup_sessions WHERE id=${lit(setupSession2)}`),'setup_due');sql(`UPDATE public.sales_application_links SET revoked_at=now()WHERE id=${lit(setupLink2)};`);setupCommand('read',{},null,uuid(),'42501',applicant,setupLink2,setupSession2);assert.equal(scalar('SELECT count(*)FROM public.sales_setup_sessions'),'2');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-offer-v4-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/migrations/002_demo_shares.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-contract-v4-preview.sql'),'utf8'));
 const offer=uuid(),offerRequest=uuid(),legalText='SYNTHETIC TECHNICAL TEST ONLY - NOT LEGAL TERMS',legal={version:'synthetic-v4',text:legalText,sha256:crypto.createHash('sha256').update(legalText).digest('hex')};
 const approve=(actor=owner,p=price,reason='Synthetic test offer approval',request=uuid(),id=offer,version='synthetic-v4',fail)=>sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_offer_create_v4(${lit(actor)},${lit(setupSite)},${lit(id)},${lit(version)},${j(p)},${j(legal)},${j(legal)},${lit(reason)},${lit(request)},clock_timestamp(),${lit(uuid())});COMMIT;`,fail);
 test('offers have no automatic price/legal fallback and approval requires owner fresh proof and exact approved price',()=>{assert.equal(scalar(`SELECT public.sales_application_offer_v4(${lit(applicant)},${lit(setupLink)})IS NULL`),'true');approve(applicant,price,'Synthetic',uuid(),offer,'synthetic-v4','42501');approve(owner,{...price,grossYen:1},'Synthetic',uuid(),offer,'synthetic-v4','22023');approve(owner,price,'Synthetic',offerRequest);approve(owner,price,'Synthetic',offerRequest);assert.equal(scalar('SELECT count(*)FROM public.sales_contract_offers'),'1');sql(`BEGIN;SET LOCAL ROLE service_role;UPDATE public.sales_contract_offers SET terms='{}';COMMIT;`,'42501');sql(`SELECT public.sales_application_offer_v4(${lit(foreign)},${lit(setupLink)});`,'42501');});
 const {load}=require('./load-ts.cjs'),{parseApplicationProfile}=load('src/lib/service-ledger/application-profile.ts'),{prepareWebAgreementV2}=load('src/lib/service-ledger/web-agreement-v2.ts');
 const profile=parseApplicationProfile({kind:'sole',representative:'架空代表',address:'架空住所',phone:'0000000000',invoiceName:'架空宛名',storeName:'架空申込食堂',storeAddress:'架空店舗住所',storePhone:'0000000000',domain1:'synthetic-first.com',domain2:'synthetic-second.com',domain3:'synthetic-third.com'},'applicant@example.invalid',true),nativeContract=uuid(),completionRequest=uuid();
 sql(`SELECT public.sales_application_resume_v3(${lit(applicant)},${lit('6'.repeat(64))},${j(profile)},(SELECT draft_revision FROM public.sales_application_links WHERE id=${lit(setupLink)}));INSERT INTO public.store_content(site_id,content)VALUES(${lit(setupSite)},'{"synthetic":"must-retain"}');INSERT INTO public.demo_shares(id,demo_site_id,share_token)VALUES('synthetic-native-share',${lit(setupSite)},'synthetic-native-token');`);
 const setupProof=JSON.parse(scalar(`SELECT to_jsonb(s)FROM public.sales_setup_sessions s WHERE id=${lit(setupSession)}`)),appRevision=Number(scalar(`SELECT draft_revision FROM public.sales_application_links WHERE id=${lit(setupLink)}`)),nativeCustomer=setupProof.customer_id;
 const agreement=prepareWebAgreementV2({contractId:nativeContract,hpId:setupSite,customerAccountId:nativeCustomer,profile,signatureName:'架空署名',corporateAuthority:null,price,consents,terms:{...legal,approved:true},privacy:{...legal,approved:true},acceptedAt:new Date().toISOString(),ip:'192.0.2.1',userAgent:'Synthetic SQL test',emailProof:{authUserId:applicant,email:'applicant@example.invalid',confirmedAt:JSON.parse(scalar(`SELECT to_jsonb(email_confirmed_at)FROM auth.users WHERE id=${lit(applicant)}`))},cardProof:{provider:'stripe_test',livemode:false,setupId:setupProof.setup_ref,methodId:setupProof.method_ref,customerId:setupProof.customer_ref,hpId:setupSite,verifiedAt:setupProof.verified_at}});
 const complete=(actor=applicant,request=completionRequest,rev=appRevision,document=agreement.document,fail)=>{const canonical=JSON.stringify(document),hash=crypto.createHash('sha256').update(canonical).digest('hex');return sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_application_complete_v4(${lit(actor)},${lit(setupLink)},${lit(setupSession)},${lit(offer)},${rev},${lit(nativeContract)},${j(document)},${lit(canonical)},${lit(hash)},${lit(request)});COMMIT;`,fail);};
 test('native completion denies foreign/stale/incomplete consents atomically without content or share changes',()=>{complete(foreign,uuid(),appRevision,agreement.document,'42501');complete(applicant,uuid(),appRevision-1,agreement.document,'PT409');complete(applicant,uuid(),appRevision,{...agreement.document,consents:{...agreement.document.consents,terms:false}},'22023');assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id=${lit(setupSite)}`),'0');assert.equal(scalar("SELECT is_active FROM public.demo_shares WHERE id='synthetic-native-share'"),'true');});
 test('native completion atomically creates test contract/evidence/PDF snapshot, binds real method, revokes demo and never bills',()=>{complete();complete();assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id=${lit(setupSite)}`),'1');assert.equal(scalar(`SELECT method_ref FROM public.sales_contracts WHERE id=${lit(nativeContract)}`),'pm_setupV4');assert.equal(scalar(`SELECT count(*)FROM public.sales_documents WHERE contract_id=${lit(nativeContract)}`),'1');assert.equal(scalar(`SELECT document->>'version'FROM public.sales_contract_evidence WHERE contract_id=${lit(nativeContract)}`),'2');assert.equal(scalar("SELECT is_active FROM public.demo_shares WHERE id='synthetic-native-share'"),'false');assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(setupSite)}`),'draft');assert.equal(scalar(`SELECT content->>'synthetic'FROM public.store_content WHERE site_id=${lit(setupSite)}`),'must-retain');assert.equal(scalar(`SELECT count(*)FROM public.sales_invoices WHERE site_id=${lit(setupSite)}`),'0');complete(applicant,uuid(),appRevision,agreement.document,'PT409');});
 test('new offer and current contractor edits never rewrite past agreement or documents',()=>{const before=scalar(`SELECT sha256 FROM public.sales_contract_evidence WHERE contract_id=${lit(nativeContract)}`);approve(owner,price,'Synthetic replacement',uuid(),uuid(),'synthetic-v4-next');sql(`UPDATE public.customers SET contractor_profile='{"representative":"Changed current profile"}'WHERE id=${lit(nativeCustomer)};`);assert.equal(scalar(`SELECT sha256 FROM public.sales_contract_evidence WHERE contract_id=${lit(nativeContract)}`),before);assert.equal(scalar(`SELECT contractor->>'representative'FROM public.sales_contracts WHERE id=${lit(nativeContract)}`),'架空代表');assert.equal(scalar(`SELECT count(*)FROM public.sales_contract_offers WHERE revoked_at is not null`),'1');});
 test('consumed application context only returns matching own completion receipt, never reusable setup or foreign result',()=>{const result=JSON.parse(scalar(`SELECT public.sales_application_context_v4(${lit(applicant)},${lit('6'.repeat(64))},${lit(completionRequest)})`));assert.equal(result.completed.contractId,nativeContract);assert.equal(result.completed.replayed,true);assert.equal(result.setup,undefined);sql(`SELECT public.sales_application_context_v4(${lit(applicant)},${lit('6'.repeat(64))});`,'42501');sql(`SELECT public.sales_application_context_v4(${lit(foreign)},${lit('6'.repeat(64))},${lit(completionRequest)});`,'42501');});
 test('re-contract blocks prior debt, then creates a new contract and six-month minimum without rewriting history',()=>{
  const nextLink=uuid(),nextHash='8'.repeat(64),nextSetup=uuid(),nextContract=uuid(),debt=uuid();
  sql(`UPDATE public.sales_contracts SET state='cancelled',ended_on=current_date,end_kind='exceptional'WHERE id=${lit(nativeContract)};INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on)VALUES(${lit(debt)},${lit(nativeContract)},${lit(setupSite)},date_trunc('month',current_date)::date,${j(price)},current_date);`);
  appIssue(nextLink,nextHash,'applicant@example.invalid',setupSite);sql(`SELECT public.sales_application_resume_v3(${lit(applicant)},${lit(nextHash)},${j(profile)},1);`);
  setupCommand('reserve',{},null,uuid(),undefined,applicant,nextLink,nextSetup);
  const rev=()=>Number(scalar(`SELECT revision FROM public.sales_setup_sessions WHERE id=${lit(nextSetup)}`));
  setupCommand('claim_setup',{},rev(),uuid(),undefined,applicant,nextLink,nextSetup);setupCommand('setup_ok',{setupId:'seti_recontractV4'},rev(),uuid(),undefined,applicant,nextLink,nextSetup);setupCommand('verified',{methodId:'pm_recontractV4',card},rev(),uuid(),undefined,applicant,nextLink,nextSetup);
  const context=JSON.parse(scalar(`SELECT public.sales_application_context_v4(${lit(applicant)},${lit(nextHash)})`)),s=context.setup;
  assert.equal(context.offer.testOnly,true);assert.equal(s.customer_key,undefined);
  const nextAgreement=prepareWebAgreementV2({contractId:nextContract,hpId:setupSite,customerAccountId:nativeCustomer,profile,signatureName:'架空再契約署名',corporateAuthority:null,price,consents,terms:{...legal,approved:true},privacy:{...legal,approved:true},acceptedAt:new Date().toISOString(),ip:'192.0.2.1',userAgent:'Synthetic re-contract',emailProof:{authUserId:applicant,email:'applicant@example.invalid',confirmedAt:JSON.parse(scalar(`SELECT to_jsonb(email_confirmed_at)FROM auth.users WHERE id=${lit(applicant)}`))},cardProof:{provider:'stripe_test',livemode:false,setupId:s.setup_ref,methodId:s.method_ref,customerId:s.customer_ref,hpId:setupSite,verifiedAt:s.verified_at}});
  const run=fail=>sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_application_complete_v4(${lit(applicant)},${lit(nextLink)},${lit(nextSetup)},${lit(context.offer.id)},${context.draftRevision},${lit(nextContract)},${j(nextAgreement.document)},${lit(nextAgreement.canonical)},${lit(nextAgreement.sha256)},${lit(nextContract)});COMMIT;`,fail);
  run('PT409');assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id=${lit(setupSite)}`),'1');
  sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_adjust_invoice_v3(${lit(owner)},${lit(setupSite)},${lit(debt)},'credit',3278,'Synthetic erroneous invoice correction',${lit(uuid())},1,clock_timestamp(),${lit(uuid())});COMMIT;`);run();
  assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id=${lit(setupSite)}`),'2');assert.equal(scalar(`SELECT count(*)FROM public.sales_contract_evidence WHERE contract_id in(${lit(nativeContract)},${lit(nextContract)})`),'2');sql(`SELECT public.sales_customer_command_v3(${lit(applicant)},${lit(setupSite)},'cancel',${j({contractId:nextContract})},${lit(uuid())},2);`,'PT409');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-offer-management-v4-preview.sql'),'utf8'));
 test('owner-only offer list hides full texts and revoke requires fresh proof, reason and retains history',()=>{sql(`SELECT public.sales_offer_read_v4(${lit(applicant)},${lit(setupSite)});`,'42501');sql(`SELECT public.sales_offer_read_v4(${lit(staff)},${lit(setupSite)});`,'42501');const rows=JSON.parse(scalar(`SELECT public.sales_offer_read_v4(${lit(owner)},${lit(setupSite)})`));assert.equal(rows.length,2);assert.equal(rows[0].terms,undefined);assert.equal(rows[0].privacy,undefined);const current=rows.find(row=>row.revoked_at===null),request=uuid();sql(`SELECT public.sales_offer_revoke_v4(${lit(owner)},${lit(setupSite)},${lit(current.id)},'Synthetic revoke',${lit(request)},now()-interval'6 minutes',${lit(uuid())});`,'42501');for(let n=0;n<2;n++)sql(`SELECT public.sales_offer_revoke_v4(${lit(owner)},${lit(setupSite)},${lit(current.id)},'Synthetic revoke',${lit(request)},clock_timestamp(),${lit(uuid())});`);assert.equal(scalar('SELECT count(*)FROM public.sales_contract_offers'),'2');assert.equal(scalar('SELECT count(*)FROM public.sales_contract_offers WHERE revoked_at is null'),'0');assert.equal(scalar(`SELECT count(*)FROM public.sales_contract_evidence WHERE contract_id=${lit(nativeContract)}`),'1');});
 test('managed offer approval uses parent-first lock wrapper without replacing original approval function',()=>{const id=uuid(),request=uuid(),query=actor=>`SELECT public.sales_offer_approve_v5(${lit(actor)},${lit(setupSite)},${lit(id)},'synthetic-managed-next',${j(price)},${j(legal)},${j(legal)},'Synthetic managed approval',${lit(request)},clock_timestamp(),${lit(uuid())});`;sql(query(applicant),'42501');sql(query(owner));sql(query(owner));assert.equal(scalar('SELECT count(*)FROM public.sales_contract_offers'),'3');const definition=scalar("SELECT pg_get_functiondef('public.sales_offer_approve_v5(uuid,text,uuid,text,jsonb,jsonb,jsonb,text,uuid,timestamptz,uuid)'::regprocedure)").toLowerCase();assert.ok(definition.indexOf('for update')<definition.indexOf('return public.sales_offer_create_v4'));});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-preconsent-v5-preview.sql'),'utf8'));
 const preSite='synthetic-preconsent-a',preLink=uuid(),preHash='9'.repeat(64),preSetup=uuid(),preConsent=uuid(),preRequest=uuid();
 sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,created_at,last_updated_at,current_staff_id)VALUES(${lit(preSite)},${lit(preSite)},'Synthetic preconsent',${lit(preSite)},'cafe','cafe','cafe','considering','demo','draft',current_date,current_date,${lit(owner)});`);
 appIssue(preLink,preHash,'applicant@example.invalid',preSite);sql(`SELECT public.sales_application_resume_v3(${lit(applicant)},${lit(preHash)},${j(profile)},1);`);
 const preOffer=scalar('SELECT id FROM public.sales_contract_offers WHERE revoked_at is null'),declaration={signature:{name:'架空同意署名',corporateAuthority:null},consents,context:{ip:'192.0.2.1',userAgent:'Synthetic pre-card consent'},reuseExistingCard:false};
 const reservePre=(data=declaration,id=preConsent,actor=applicant,fail)=>sql(`SELECT public.sales_setup_reserve_v5(${lit(actor)},${lit(preLink)},${lit(preSetup)},${lit(preOffer)},2,${j(data)},${lit(id)});`,fail);
 test('pre-card consent is immutable, bound to current offer/draft and persisted before any setup dispatch',()=>{reservePre(declaration,uuid(),foreign,'42501');reservePre({...declaration,consents:{...consents,terms:false}},uuid(),applicant,'22023');assert.equal(scalar(`SELECT count(*)FROM public.sales_setup_sessions WHERE application_id=${lit(preLink)}`),'0');reservePre();reservePre();assert.equal(scalar(`SELECT count(*)FROM public.sales_application_consents WHERE application_id=${lit(preLink)}`),'1');assert.equal(scalar(`SELECT state FROM public.sales_setup_sessions WHERE id=${lit(preSetup)}`),'setup_due');sql('BEGIN;SET LOCAL ROLE authenticated;SELECT * FROM public.sales_application_consents;COMMIT;','42501');sql(`BEGIN;SET LOCAL ROLE service_role;UPDATE public.sales_application_consents SET document='{}'WHERE id=${lit(preConsent)};COMMIT;`,'42501');});
 const preRev=()=>Number(scalar(`SELECT revision FROM public.sales_setup_sessions WHERE id=${lit(preSetup)}`));
 setupCommand('claim_setup',{},preRev(),uuid(),undefined,applicant,preLink,preSetup);setupCommand('setup_ok',{setupId:'seti_preconsentV5'},preRev(),uuid(),undefined,applicant,preLink,preSetup);setupCommand('verified',{methodId:'pm_preconsentV5',card},preRev(),uuid(),undefined,applicant,preLink,preSetup);
 const preProof=JSON.parse(scalar(`SELECT to_jsonb(s)FROM public.sales_setup_sessions s WHERE id=${lit(preSetup)}`)),reConsent=uuid(),renewed={...declaration,signature:{name:'架空再同意署名',corporateAuthority:null},reuseExistingCard:true};
 const makePreAgreement=name=>prepareWebAgreementV2({contractId:preRequest,hpId:preSite,customerAccountId:nativeCustomer,profile,signatureName:name,corporateAuthority:null,price,consents,terms:{...legal,approved:true},privacy:{...legal,approved:true},acceptedAt:new Date().toISOString(),ip:'192.0.2.1',userAgent:'Synthetic final consent',emailProof:{authUserId:applicant,email:'applicant@example.invalid',confirmedAt:JSON.parse(scalar(`SELECT to_jsonb(email_confirmed_at)FROM auth.users WHERE id=${lit(applicant)}`))},cardProof:{provider:'stripe_test',livemode:false,setupId:preProof.setup_ref,methodId:preProof.method_ref,customerId:preProof.customer_ref,hpId:preSite,verifiedAt:preProof.verified_at}});
 const runPre=(evidence,consentId,fail)=>sql(`SELECT public.sales_application_complete_v5(${lit(applicant)},${lit(preLink)},${lit(preSetup)},${lit(preOffer)},2,${lit(preRequest)},${j(evidence.document)},${lit(evidence.canonical)},${lit(evidence.sha256)},${lit(preRequest)},${lit(consentId)});`,fail);
 test('post-card re-consent requires explicit reuse and final agreement must exactly match retained consent',()=>{reservePre({...renewed,reuseExistingCard:false},uuid(),applicant,'22023');reservePre(renewed,reConsent);assert.equal(scalar(`SELECT count(*)FROM public.sales_application_consents WHERE application_id=${lit(preLink)}`),'2');const wrong=makePreAgreement('Different signature');runPre(wrong,reConsent,'22023');const evidence=makePreAgreement('架空再同意署名');runPre(evidence,reConsent);runPre(evidence,reConsent);assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id=${lit(preSite)}`),'1');assert.equal(scalar(`SELECT count(*)FROM public.sales_invoices WHERE site_id=${lit(preSite)}`),'0');const result=JSON.parse(scalar(`SELECT public.sales_application_context_v5(${lit(applicant)},${lit(preHash)},${lit(preRequest)})`));assert.equal(result.completed.contractId,preRequest);});
 test('corporate pre-card consent requires applicant and authority and rejects invalid domain before setup creation',()=>{const site='synthetic-corporate-consent',link=uuid(),session=uuid(),hash='b'.repeat(64),corp={...profile,kind:'corporation',legalName:'架空検証法人',applicant:''};sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,created_at,last_updated_at,current_staff_id)VALUES(${lit(site)},${lit(site)},'Synthetic corporate',${lit(site)},'cafe','cafe','cafe','considering','demo','draft',current_date,current_date,${lit(owner)});`);appIssue(link,hash,'applicant@example.invalid',site);sql(`SELECT public.sales_application_resume_v3(${lit(applicant)},${lit(hash)},${j(corp)},1);`);const rev=()=>Number(scalar(`SELECT draft_revision FROM public.sales_application_links WHERE id=${lit(link)}`)),data={...declaration,signature:{name:'架空法人署名',corporateAuthority:true}};const run=(value,fail)=>sql(`SELECT public.sales_setup_reserve_v5(${lit(applicant)},${lit(link)},${lit(session)},${lit(preOffer)},${rev()},${j(value)},${lit(uuid())});`,fail);run(data,'22023');corp.applicant='架空申込者';corp.domain2='bad-domain';sql(`SELECT public.sales_application_resume_v3(${lit(applicant)},${lit(hash)},${j(corp)},${rev()});`);run(data,'22023');corp.domain2=profile.domain2;sql(`SELECT public.sales_application_resume_v3(${lit(applicant)},${lit(hash)},${j(corp)},${rev()});`);run({...data,signature:{...data.signature,corporateAuthority:false}},'22023');assert.equal(scalar(`SELECT count(*)FROM public.sales_setup_sessions WHERE application_id=${lit(link)}`),'0');run(data);assert.equal(scalar(`SELECT count(*)FROM public.sales_application_consents WHERE application_id=${lit(link)}`),'1');assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id=${lit(site)}`),'0');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-setup-recovery-v6-preview.sql'),'utf8'));
 const recoveryActor=uuid(),recoverySite='synthetic-recovery-a',recoverySite2='synthetic-recovery-b',recoveryLink=uuid(),recoveryLink2=uuid(),recoverySession=uuid(),recoverySession2=uuid(),recoveryRequest=uuid();
 sql(`INSERT INTO auth.users(id,email,email_confirmed_at)VALUES(${lit(recoveryActor)},'recovery@example.invalid',now());`);
 for(const site of [recoverySite,recoverySite2])sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,created_at,last_updated_at,current_staff_id)VALUES(${lit(site)},${lit(site)},'Synthetic recovery',${lit(site)},'cafe','cafe','cafe','considering','demo','draft',current_date,current_date,${lit(owner)});`);
 appIssue(recoveryLink,'c'.repeat(64),'recovery@example.invalid',recoverySite);appIssue(recoveryLink2,'0'.repeat(64),'recovery@example.invalid',recoverySite2);
 for(const hash of ['c'.repeat(64),'0'.repeat(64)])sql(`SELECT public.sales_application_resume_v3(${lit(recoveryActor)},${lit(hash)});`);
 const recRev=id=>Number(scalar(`SELECT revision FROM public.sales_setup_sessions WHERE id=${lit(id)}`));
 setupCommand('reserve',{},null,uuid(),undefined,recoveryActor,recoveryLink,recoverySession);setupCommand('claim_customer',{},recRev(recoverySession),uuid(),undefined,recoveryActor,recoveryLink,recoverySession);setupCommand('customer_unknown',{},recRev(recoverySession),uuid(),undefined,recoveryActor,recoveryLink,recoverySession);
 sql(`UPDATE public.sales_application_links SET revoked_at=now(),issued_at=now()-interval'31 days',expires_at=now()-interval'1 day'WHERE id=${lit(recoveryLink)};`);
 test('unknown customer can be owner-reconciled after link expiry with fresh proof, CAS, permanent receipt and no link reactivation',()=>{sql(`SELECT public.sales_setup_inspect_v6(${lit(recoveryActor)},${lit(recoverySession)});`,'42501');const inspected=JSON.parse(scalar(`SELECT public.sales_setup_inspect_v6(${lit(owner)},${lit(recoverySession)})`));assert.equal(inspected.customer_key,undefined);const revision=recRev(recoverySession),run=(actor,at='clock_timestamp()',fail)=>sql(`SELECT public.sales_setup_reconcile_v6(${lit(actor)},${lit(recoverySession)},${revision},'customer','cus_recoveredV6','Synthetic provider-object reconciliation',${lit(recoveryRequest)},${at},${lit(uuid())});`,fail);run(recoveryActor,'clock_timestamp()','42501');run(owner,"now()-interval'6 minutes'",'42501');run(owner);run(owner);assert.equal(scalar(`SELECT customer_ref FROM public.sales_setup_sessions WHERE id=${lit(recoverySession)}`),'cus_recoveredV6');assert.equal(scalar(`SELECT revoked_at IS NOT NULL AND expires_at<now()FROM public.sales_application_links WHERE id=${lit(recoveryLink)}`),'true');const status=JSON.parse(scalar(`SELECT public.sales_setup_recovery_status_v6(${lit(owner)},${lit(recoverySession)},${lit(recoveryRequest)},'customer','cus_recoveredV6','Synthetic provider-object reconciliation')`));assert.equal(status.replayed,true);sql(`SELECT public.sales_setup_recovery_status_v6(${lit(owner)},${lit(recoverySession)},${lit(recoveryRequest)},'customer','cus_other','Synthetic provider-object reconciliation');`,'PT409');setupCommand('read',{},null,uuid(),'42501',recoveryActor,recoveryLink,recoverySession);});
 setupCommand('reserve',{},null,uuid(),undefined,recoveryActor,recoveryLink2,recoverySession2);setupCommand('claim_setup',{},recRev(recoverySession2),uuid(),undefined,recoveryActor,recoveryLink2,recoverySession2);setupCommand('setup_unknown',{},recRev(recoverySession2),uuid(),undefined,recoveryActor,recoveryLink2,recoverySession2);sql(`UPDATE public.sales_application_links SET revoked_at=now()WHERE id=${lit(recoveryLink2)};`);
 test('unknown setup recovery records provider ID without verification/contract/charge/publication or dropping history',()=>{const revision=recRev(recoverySession2);sql(`SELECT public.sales_setup_reconcile_v6(${lit(owner)},${lit(recoverySession2)},${revision-1},'setup','seti_recoveredV6','Synthetic',${lit(uuid())},clock_timestamp(),${lit(uuid())});`,'PT409');sql(`SELECT public.sales_setup_reconcile_v6(${lit(owner)},${lit(recoverySession2)},${revision},'setup','seti_recoveredV6','Synthetic',${lit(uuid())},clock_timestamp(),${lit(uuid())});`);assert.equal(scalar(`SELECT state FROM public.sales_setup_sessions WHERE id=${lit(recoverySession2)}`),'created');assert.equal(scalar(`SELECT verified_at IS NULL FROM public.sales_setup_sessions WHERE id=${lit(recoverySession2)}`),'true');assert.equal(scalar(`SELECT count(*)FROM public.sales_contracts WHERE site_id in(${lit(recoverySite)},${lit(recoverySite2)})`),'0');assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(recoverySite2)}`),'draft');});

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-support-v1-preview.sql'),'utf8'));
 const supportTicket=uuid(),supportReply=uuid();
 const support=(actor,action,data,rev=null,request=uuid(),fail)=>sql(`BEGIN;SET LOCAL ROLE service_role;SELECT public.sales_support_write_v1(${lit(actor)},'synthetic-ledger-a',${lit(action)},${j(data)},${lit(request)},${rev===null?'NULL':rev});COMMIT;`,fail);
 test('support persists after contract end, deduplicates requests and never sends mail',()=>{support(customer,'create',{category:'system',subject:'Synthetic inquiry',body:'Synthetic body'},null,supportTicket);support(customer,'create',{category:'system',subject:'Synthetic inquiry',body:'Synthetic body'},null,supportTicket);assert.equal(scalar(`SELECT count(*)FROM public.sales_support_messages WHERE ticket_id=${lit(supportTicket)}`),'1');assert.equal(scalar(`SELECT state FROM public.sales_mail_outbox WHERE dedupe_key='support:'||${lit(supportTicket)}`),'pending');});
 test('support rejects foreign actors, escalation, malformed attachments and stale revisions',()=>{support(foreign,'reply',{ticketId:supportTicket,body:'Denied'},1,uuid(),'42501');support(customer,'state',{ticketId:supportTicket,state:'closed'},1,uuid(),'42501');support(owner,'create',{category:'system',subject:'Denied',body:'Denied'},null,uuid(),'42501');support(customer,'create',{category:'system',subject:'Denied',body:'Denied',attachments:['foreign']},null,uuid(),'22023');support(owner,'reply',{ticketId:supportTicket,body:'Synthetic answer'},1,supportReply);support(owner,'reply',{ticketId:supportTicket,body:'Synthetic answer'},1,supportReply);support(customer,'reply',{ticketId:supportTicket,body:'Stale'},1,uuid(),'PT409');assert.equal(scalar(`SELECT revision FROM public.sales_support_tickets WHERE id=${lit(supportTicket)}`),'2');});
 test('support read projects only thread fields and messages remain immutable',()=>{const value=JSON.parse(scalar(`SELECT public.sales_support_read_v1(${lit(customer)},'synthetic-ledger-a',${lit(supportTicket)})`));assert.equal(value.items.length,2);assert.equal(value.items[0].actor_id,undefined);assert.equal(value.ticket.state,'waiting_customer');sql(`SELECT public.sales_support_read_v1(${lit(foreign)},'synthetic-ledger-b',${lit(supportTicket)});`,'42501');sql(`BEGIN;SET LOCAL ROLE service_role;UPDATE public.sales_support_messages SET body='Changed'WHERE ticket_id=${lit(supportTicket)};COMMIT;`,'42501');sql('BEGIN;SET LOCAL ROLE authenticated;SELECT *FROM public.sales_support_tickets;COMMIT;','42501');});

 test('support keyset pagination is bounded and history follows current membership rather than former staff',()=>{sql(`INSERT INTO public.sales_support_tickets(id,site_id,customer_id,created_by,category,subject)SELECT gen_random_uuid(),'synthetic-ledger-a','synthetic-ca',${lit(customer)},'system','Synthetic pagination '||n FROM generate_series(1,22)n;INSERT INTO public.sales_support_messages(id,ticket_id,actor_id,actor_role,body)SELECT gen_random_uuid(),${lit(supportTicket)},${lit(customer)},'customer','Synthetic history '||n FROM generate_series(1,52)n;`);const page=JSON.parse(scalar(`SELECT public.sales_support_read_v1(${lit(customer)},'synthetic-ledger-a')`));assert.equal(page.items.length,20);assert.ok(page.next);const next=JSON.parse(scalar(`SELECT public.sales_support_read_v1(${lit(customer)},'synthetic-ledger-a',NULL,${lit(page.next.before)},${lit(page.next.id)})`));assert.equal(next.items.length,3);assert.equal(new Set([...page.items,...next.items].map(x=>x.id)).size,23);const thread=JSON.parse(scalar(`SELECT public.sales_support_read_v1(${lit(customer)},'synthetic-ledger-a',${lit(supportTicket)})`));assert.equal(thread.items.length,50);assert.ok(thread.next);sql(`UPDATE public.demo_sites SET current_staff_id=${lit(staff)}WHERE id='synthetic-ledger-a';SELECT public.sales_support_read_v1(${lit(staff)},'synthetic-ledger-a');UPDATE public.demo_sites SET current_staff_id=${lit(owner)}WHERE id='synthetic-ledger-a';`);sql(`SELECT public.sales_support_read_v1(${lit(staff)},'synthetic-ledger-a');`,'42501');sql(`UPDATE public.demo_sites SET customer_id='synthetic-cb'WHERE id='synthetic-ledger-a';`);sql(`SELECT public.sales_support_read_v1(${lit(foreign)},'synthetic-ledger-a');`,'42501');sql(`SELECT public.sales_support_read_v1(${lit(foreign)},'synthetic-ledger-a',${lit(supportTicket)});`,'42501');assert.equal(JSON.parse(scalar(`SELECT public.sales_support_read_v1(${lit(owner)},'synthetic-ledger-a',${lit(supportTicket)})`)).items.length,50);});

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-lifecycle-v1-preview.sql'),'utf8'));
 const lifecycleSite='synthetic-lifecycle',lifecycleContract=uuid(),lifecycleRequest=uuid(),lifecycleInvoice=uuid();
 sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,created_at,last_updated_at)VALUES('${lifecycleSite}','${lifecycleSite}','Synthetic lifecycle','${lifecycleSite}','cafe','cafe','cafe','contracted','contracted','published','synthetic-ca',current_date,current_date);INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,ended_on,end_kind,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)VALUES(${lit(lifecycleContract)},'${lifecycleSite}','synthetic-ca','cancellation_requested',current_date-interval'8 months',current_date-1,'voluntary',${j(price)},'{}','{}','{}','seti_lifecycle',now(),now(),${lit(owner)});INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on)VALUES(${lit(lifecycleInvoice)},${lit(lifecycleContract)},'${lifecycleSite}',date_trunc('month',current_date-1)::date,${j(price)},(date_trunc('month',current_date-1)+interval'1 month 19 days')::date);`);
 const tick=(actor=owner,revision=1,request=lifecycleRequest,fail)=>sql(`SELECT public.sales_lifecycle_tick_v1(${lit(actor)},'${lifecycleSite}',${lit(lifecycleContract)},${revision},${lit(request)});`,fail);
 test('canonical lifecycle ends at JST midnight without deleting final debt or changing retained evidence',()=>{tick(customer,1,uuid(),'42501');tick(owner,0,uuid(),'22023');tick();tick();assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(lifecycleContract)}`),'ended');assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id='${lifecycleSite}'`),'draft');assert.equal(scalar(`SELECT price->>'grossYen'FROM public.sales_invoices WHERE id=${lit(lifecycleInvoice)}`),'3278');tick(owner,1,uuid(),'PT409');});
 const reminderContract=uuid();sql(`INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by,reminder_on)VALUES(${lit(reminderContract)},'${lifecycleSite}','synthetic-ca','active',(date_trunc('month',current_date)-interval'6 months')::date,${j(price)},'{}','{}','{}','seti_lifecycle_reminder',now(),now(),${lit(owner)},date_trunc('month',current_date)::date);UPDATE public.demo_sites SET publish_status='published'WHERE id='${lifecycleSite}';`);
 test('reminder ticks queue once without cancellation and old-contract retries never stop a new HP',()=>{for(let i=0;i<2;i++)sql(`SELECT public.sales_lifecycle_tick_v1(${lit(owner)},'${lifecycleSite}',${lit(reminderContract)},1,${lit(uuid())});`);assert.equal(scalar(`SELECT count(*)FROM public.sales_mail_outbox WHERE dedupe_key LIKE 'contract:'||${lit(reminderContract)}||':reminder:%'`),'1');assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(reminderContract)}`),'active');tick(owner,2,uuid());assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id='${lifecycleSite}'`),'published');assert.equal(scalar(`SELECT count(*)FROM public.sales_payment_attempts WHERE invoice_id=${lit(lifecycleInvoice)}`),'0');});

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-invoice-period-v4-preview.sql'),'utf8'));
 const issuePeriod=scalar("SELECT(date_trunc('month',current_date)-interval'2 months')::date"),periodInvoice=uuid(),periodRequest=uuid();
 const periodIssue=(actor=owner,period=issuePeriod,revision=2,invoice=periodInvoice,request=periodRequest,fail)=>sql(`SELECT public.sales_issue_period_v4(${lit(actor)},'${lifecycleSite}',${lit(lifecycleContract)},${lit(period)},${revision},${lit(invoice)},${lit(request)});`,fail);
 test('per-contract invoicing creates full price after contract end even when a later contract exists',()=>{periodIssue(customer,issuePeriod,2,uuid(),uuid(),'42501');periodIssue(owner,issuePeriod,1,uuid(),uuid(),'PT409');periodIssue();periodIssue();assert.equal(scalar(`SELECT price->>'grossYen'FROM public.sales_invoices WHERE id=${lit(periodInvoice)}`),'3278');assert.equal(scalar(`SELECT due_on=(period+interval'1 month 19 days')::date FROM public.sales_invoices WHERE id=${lit(periodInvoice)}`),'true');assert.equal(scalar(`SELECT count(*)FROM public.sales_documents WHERE invoice_id=${lit(periodInvoice)}`),'1');assert.equal(scalar(`SELECT count(*)FROM public.sales_payment_attempts WHERE invoice_id=${lit(periodInvoice)}`),'0');});
 test('invoice duplicate request or new request cannot double bill or rewrite original document',()=>{const before=scalar(`SELECT sha256 FROM public.sales_documents WHERE invoice_id=${lit(periodInvoice)}`);sql(`UPDATE public.sales_invoices SET paid_yen=3278 WHERE id=${lit(periodInvoice)};`);periodIssue(owner,issuePeriod,2,uuid(),uuid());assert.equal(scalar(`SELECT count(*)FROM public.sales_invoices WHERE site_id='${lifecycleSite}'AND period=${lit(issuePeriod)}`),'1');assert.equal(scalar(`SELECT sha256 FROM public.sales_documents WHERE invoice_id=${lit(periodInvoice)}`),before);periodIssue(owner,scalar("SELECT(date_trunc('month',current_date)+interval'1 month')::date"),2,uuid(),uuid(),'PT409');sql(`UPDATE public.sales_invoices SET state='void'WHERE id=${lit(periodInvoice)};`);periodIssue(owner,issuePeriod,2,uuid(),uuid(),'PT409');});

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-mail-dispatch-v1-preview.sql'),'utf8'));
 const mail=uuid(),dispatch=uuid(),providerMail=uuid(),envelope={from:'sender@example.invalid',to:'recipient@example.invalid',subject:'Synthetic notification',text:'Synthetic only',testOnly:true};
 sql(`INSERT INTO public.sales_mail_outbox(id,site_id,kind,dedupe_key,payload)VALUES(${lit(mail)},'${lifecycleSite}','synthetic',${lit(mail)},'{"testOnly":true}');`);
 const claim=(actor=owner,request=dispatch,body=envelope,limit=100,checked='clock_timestamp()',fail)=>sql(`SELECT public.sales_mail_claim_v1(${lit(actor)},${lit(mail)},${lit(request)},${j(body)},${limit},3000,0,0,${checked});`,fail);
 test('TEST mail reservation commits before dispatch, verifies owner and fresh quota, counts pending/unknown conservatively',()=>{claim(customer,uuid(),envelope,100,'clock_timestamp()','42501');claim(owner,uuid(),{...envelope,to:'real@example.com'},100,'clock_timestamp()','22023');claim(owner,uuid(),envelope,100,"clock_timestamp()-interval'2 minutes'",'22023');claim(owner,uuid(),envelope,0,'clock_timestamp()','22023');claim();claim();assert.equal(scalar(`SELECT count(*)FROM public.sales_mail_dispatches WHERE outbox_id=${lit(mail)}`),'1');assert.equal(scalar(`SELECT state FROM public.sales_mail_outbox WHERE id=${lit(mail)}`),'processing');claim(owner,uuid(),envelope,100,'clock_timestamp()','PT409');});
 const mailResult=(state,ref=null,revision=1,code='SYNTHETIC',fail)=>sql(`SELECT public.sales_mail_result_v1(${lit(owner)},${lit(dispatch)},${revision},${lit(state)},${ref===null?'NULL':lit(ref)},${lit(code)});`,fail);
 test('unknown mail remains blocked beyond provider idempotency window; verified acceptance is retained and cannot be changed',()=>{mailResult('unknown');mailResult('unknown');mailResult('rejected',null,2,'SYNTHETIC','PT409');claim(owner,uuid(),envelope,100,'clock_timestamp()','PT409');mailResult('accepted',providerMail,2);mailResult('accepted',providerMail,2);mailResult('rejected',null,3,'SYNTHETIC','PT409');assert.equal(scalar(`SELECT state FROM public.sales_mail_outbox WHERE id=${lit(mail)}`),'sent');sql(`BEGIN;SET LOCAL ROLE authenticated;SELECT *FROM public.sales_mail_dispatches;COMMIT;`,'42501');sql(`UPDATE public.sales_mail_dispatches SET envelope='{}',revision=revision+1 WHERE id=${lit(dispatch)};`,'PT409');});
 test('quota failure changes neither outbox nor reservations and definitive rejection alone allows retry',()=>{const other=uuid(),attempt=uuid();sql(`INSERT INTO public.sales_mail_outbox(id,site_id,kind,dedupe_key,payload)VALUES(${lit(other)},'${lifecycleSite}','synthetic',${lit(other)},'{"testOnly":true}');`);const attemptMail=(id,day=100,fail)=>sql(`SELECT public.sales_mail_claim_v1(${lit(owner)},${lit(other)},${lit(id)},${j(envelope)},${day},3000,0,0,clock_timestamp());`,fail);attemptMail(attempt,1,'PT429');assert.equal(scalar(`SELECT state FROM public.sales_mail_outbox WHERE id=${lit(other)}`),'pending');attemptMail(attempt);sql(`SELECT public.sales_mail_result_v1(${lit(owner)},${lit(attempt)},1,'rejected',NULL,'DEFINITIVE_REJECTION');`);attemptMail(uuid());assert.equal(scalar(`SELECT count(*)FROM public.sales_mail_dispatches WHERE outbox_id=${lit(other)}`),'2');});

 test('mail rejects header injection and records can never change an unknown send to a retryable rejection',()=>{claim(owner,uuid(),{...envelope,subject:'Bad\r\nInjected'},100,'clock_timestamp()','22023');const pending=scalar("SELECT id FROM public.sales_mail_dispatches WHERE state='claimed'LIMIT 1");sql(`SELECT public.sales_mail_result_v1(${lit(owner)},${lit(pending)},1,'unknown',NULL,'SYNTHETIC_UNKNOWN');`);sql(`UPDATE public.sales_mail_dispatches SET state='rejected',revision=revision+1 WHERE id=${lit(pending)};`,'PT409');});

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-job-read-v1-preview.sql'),'utf8'));
 test('job reminder metadata is owner-only and exact HP/current contract scoped',()=>{sql(`SELECT public.sales_job_reminders_v1(${lit(customer)},'${lifecycleSite}');`,'42501');const keys=JSON.parse(scalar(`SELECT public.sales_job_reminders_v1(${lit(owner)},'${lifecycleSite}')`));assert.equal(keys.length,1);assert.ok(keys[0].includes(reminderContract));assert.deepEqual(JSON.parse(scalar(`SELECT public.sales_job_reminders_v1(${lit(owner)},'synthetic-ledger-b')`)),[]);});

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-document-file-v1-preview.sql'),'utf8'));
 const archiveDocument=scalar(`SELECT id FROM public.sales_documents WHERE invoice_id=${lit(periodInvoice)}`),archiveData={pdfSha:'d'.repeat(64),byteSize:100,renderer:'document-v1'};
 const archiveWrite=(actor,action,data=archiveData,revision=null,fail)=>sql(`SELECT public.sales_document_file_write_v1(${lit(actor)},'${lifecycleSite}',${lit(archiveDocument)},${lit(action)},${j(data)},${revision===null?'NULL':revision});`,fail);
 test('original PDF metadata reserves immutable document/site/snapshot/content-addressed identity without DB binary storage',()=>{archiveWrite(foreign,'reserve',archiveData,null,'42501');archiveWrite(owner,'reserve');archiveWrite(customer,'reserve');assert.equal(scalar(`SELECT state FROM public.sales_document_files WHERE document_id=${lit(archiveDocument)}`),'reserved');archiveWrite(owner,'reserve',{...archiveData,pdfSha:'e'.repeat(64)},null,'PT409');archiveWrite(owner,'reserve',{...archiveData,renderer:'contract-v2'},null,'22023');assert.equal(scalar(`SELECT count(*)FROM public.sales_document_files WHERE document_id=${lit(archiveDocument)}`),'1');});
 test('original PDF metadata verifies with CAS, replays exact result, denies cross-account/direct roles and immutable changes',()=>{archiveWrite(owner,'verify',archiveData,0,'PT409');archiveWrite(owner,'verify',archiveData,1);archiveWrite(customer,'verify',archiveData,1);assert.equal(scalar(`SELECT revision FROM public.sales_document_files WHERE document_id=${lit(archiveDocument)}`),'2');sql(`SELECT public.sales_document_file_read_v1(${lit(foreign)},'${lifecycleSite}',${lit(archiveDocument)});`,'42501');sql('BEGIN;SET LOCAL ROLE authenticated;SELECT *FROM public.sales_document_files;COMMIT;','42501');sql(`UPDATE public.sales_document_files SET state='reserved',verified_at=NULL,revision=revision+1 WHERE document_id=${lit(archiveDocument)};`,'PT409');});

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-document-access-v1-preview.sql'),'utf8'));
 test('ended customer can list and read their original; reassigned and foreign actors cannot',()=>{
  const read=(actor,fn)=>`SELECT public.${fn}(${lit(actor)},${lit(lifecycleSite)},${lit(archiveDocument)})`;
  assert.equal(JSON.parse(scalar(read(customer,'sales_document_file_read_v1'))).state,'verified');
  assert.equal(JSON.parse(scalar(read(customer,'sales_document_get_v3'))).id,archiveDocument);
  assert.ok(JSON.parse(scalar(`SELECT public.sales_document_list_v3(${lit(customer)},${lit(lifecycleSite)})`)).documents.some(row=>row.id===archiveDocument));
  sql(read(foreign,'sales_document_get_v3')+';','42501');
  sql(`BEGIN;UPDATE public.demo_sites SET customer_id='synthetic-cb' WHERE id=${lit(lifecycleSite)};${read(foreign,'sales_document_file_read_v1')};ROLLBACK;`,'42501');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-document-archive-jobs-v1-preview.sql'),'utf8'));
 test('document issuance queues automatically and failed original storage remains visible for safe retry',()=>{
  const doc=uuid(),first=uuid(),second=uuid();
  sql(`INSERT INTO public.sales_documents(id,site_id,contract_id,invoice_id,kind,source_id,number,document,canonical,sha256)
   SELECT ${lit(doc)},site_id,contract_id,invoice_id,kind,${lit(doc)},${lit(doc)},document,canonical,sha256
   FROM public.sales_documents WHERE id=${lit(archiveDocument)};`);
  const claim=(actor,lease)=>`SELECT public.sales_document_archive_claim_v1(${lit(actor)},${lit(lease)})`;
  const finish=(lease,ok)=>`SELECT public.sales_document_archive_finish_v1(${lit(owner)},${lit(lease)},${lit(doc)},${ok})`;
  sql(claim(foreign,first)+';','42501');
  assert.deepEqual(JSON.parse(scalar(claim(owner,first))),[{documentId:doc,siteId:lifecycleSite}]);
  assert.deepEqual(JSON.parse(scalar(claim(owner,second))),[]);
  sql(finish(first,true)+';','PT409');
  assert.equal(scalar(finish(first,false)),'retry');
  assert.deepEqual(JSON.parse(scalar(`SELECT public.sales_document_archive_status_v1(${lit(owner)})`)),{retry:1,review:0});
  assert.equal(scalar(`SELECT count(*) FROM public.sales_audit WHERE action='document_archive_retry' AND details->>'documentId'=${lit(doc)}`),'1');
  sql(`UPDATE saku_ledger_private.document_archive_jobs_v1 SET due_at=clock_timestamp()-interval'1 second' WHERE document_id=${lit(doc)};`);
  assert.equal(JSON.parse(scalar(claim(owner,second)))[0].documentId,doc);
  for(const action of ['reserve','verify'])sql(`SELECT public.sales_document_file_write_v1(${lit(owner)},${lit(lifecycleSite)},
   ${lit(doc)},${lit(action)},${j(archiveData)},${action==='reserve'?'NULL':1});`);
  assert.equal(scalar(finish(second,true)),'saved');
  assert.deepEqual(JSON.parse(scalar(claim(owner,first))),[]);
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-support-index-v2-preview.sql'),'utf8'));
 test('operator inquiry index scopes current staff and protects former-account histories with bounded metadata pagination',()=>{sql(`SELECT public.sales_support_index_v2(${lit(customer)});`,'42501');const all=JSON.parse(scalar(`SELECT public.sales_support_index_v2(${lit(owner)})`));assert.equal(all.items.length,20);assert.ok(all.next);assert.equal(all.items[0].body,undefined);assert.equal(all.items[0].customer_id,undefined);const state=JSON.parse(scalar(`SELECT public.sales_support_index_v2(${lit(owner)},'waiting_customer')`));assert.equal(state.items.length,1);sql(`UPDATE public.demo_sites SET current_staff_id=${lit(staff)},customer_id='synthetic-cb'WHERE id='synthetic-ledger-a';`);assert.equal(JSON.parse(scalar(`SELECT public.sales_support_index_v2(${lit(staff)})`)).items.length,0);sql(`UPDATE public.demo_sites SET customer_id='synthetic-ca'WHERE id='synthetic-ledger-a';`);assert.equal(JSON.parse(scalar(`SELECT public.sales_support_index_v2(${lit(staff)})`)).items.length,20);sql(`UPDATE public.demo_sites SET current_staff_id=${lit(owner)}WHERE id='synthetic-ledger-a';`);assert.equal(JSON.parse(scalar(`SELECT public.sales_support_index_v2(${lit(staff)})`)).items.length,0);});

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-cancel-mail-v4-preview.sql'),'utf8'));
 const mailCancelSite='synthetic-mail-cancel',mailCancelContract=uuid(),mailCancelRequest=uuid();
 sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,created_at,last_updated_at)VALUES('${mailCancelSite}','${mailCancelSite}','Synthetic mail cancel','${mailCancelSite}','cafe','cafe','cafe','contracted','contracted','draft','synthetic-ca',current_date,current_date);INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)VALUES(${lit(mailCancelContract)},'${mailCancelSite}','synthetic-ca','active',current_date-interval'7 months',${j(price)},'{}','{}','{}','seti_mailCancel',now(),now(),${lit(owner)});`);
 const cancelMail=(actor=customer,request=mailCancelRequest,revision=1,fail)=>sql(`SELECT public.sales_customer_cancel_v4(${lit(actor)},'${mailCancelSite}','cancel',${j({contractId:mailCancelContract})},${lit(request)},${revision});`,fail);
 test('new customer cancellation atomically binds email receipt to original HP/contract/account without changing term or debt rules',()=>{cancelMail(foreign,uuid(),1,'42501');cancelMail();cancelMail();const payload=JSON.parse(scalar(`SELECT payload FROM public.sales_mail_outbox WHERE dedupe_key=${lit(mailCancelRequest)}||':cancel'`));assert.equal(payload.contractId,mailCancelContract);assert.equal(payload.customerId,'synthetic-ca');assert.equal(payload.requestId,mailCancelRequest);assert.equal(payload.testOnly,true);assert.equal(scalar(`SELECT count(*)FROM public.sales_mail_outbox WHERE dedupe_key=${lit(mailCancelRequest)}||':cancel'`),'1');assert.equal(scalar(`SELECT ended_on=(date_trunc('month',current_date)+interval'1 month -1 day')::date FROM public.sales_contracts WHERE id=${lit(mailCancelContract)}`),'true');});
 test('new wrapper preserves historical legacy cancellation payload on replay, no lazy backfill',()=>{sql(`SELECT public.sales_customer_command_v3(${lit(customer)},'${mailCancelSite}','withdraw',${j({contractId:mailCancelContract})},${lit(uuid())},2);`);const old=uuid();sql(`SELECT public.sales_customer_command_v3(${lit(customer)},'${mailCancelSite}','cancel',${j({contractId:mailCancelContract})},${lit(old)},3);`);const before=scalar(`SELECT payload FROM public.sales_mail_outbox WHERE dedupe_key=${lit(old)}||':cancel'`);cancelMail(customer,old,3);assert.equal(scalar(`SELECT payload FROM public.sales_mail_outbox WHERE dedupe_key=${lit(old)}||':cancel'`),before);assert.equal(JSON.parse(before).contractId,undefined);});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-retention-source-v1-preview.sql'),'utf8'));
 test('retention metadata source requires active owner in DB, excludes pending, never returns terms or image content',()=>{for(const actor of [staff,customer,foreign])sql(`SELECT public.sales_retention_source_v1(${lit(actor)},current_date-3650,current_date+1);`,'42501');sql(`BEGIN;SET LOCAL ROLE authenticated;SELECT public.sales_retention_source_v1(${lit(owner)},current_date-3650,current_date+1);COMMIT;`,'42501');const value=JSON.parse(scalar(`SELECT public.sales_retention_source_v1(${lit(owner)},current_date-3650,current_date+1)`));assert.equal(value.role,'owner');assert.equal(value.complete,true);assert.ok(value.items.length>0);for(const r of value.items){assert.equal(r.terms,undefined);assert.equal(r.contractor,undefined);assert.notEqual(r.state,'pending');assert.ok(Object.hasOwn(r,'establishedAt'));}sql(`SELECT public.sales_retention_source_v1(${lit(owner)},current_date,current_date);`,'22023');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-scheduler-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-customer-editor-fixture-isolation-v1-preview.sql'),'utf8'));
 test('dedicated customer editing contract is excluded from ordinary workloads',()=>{
  const separate=uuid(),fixture='synthetic-hp-customer-qa-20261206';
  sql("ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz; INSERT INTO auth.users(id,email,email_confirmed_at)VALUES("+lit(separate)+",'isolated@example.invalid',now());");
  const seed=fs.readFileSync(path.join(root,'supabase/proposals/service-customer-editor-fixture-seed.LOCAL.sql'),'utf8');
  const agedSeed=seed.replace("'active',today,","'active',today-365,");
  assert.notEqual(agedSeed,seed);
  sql(agedSeed.replace('begin;',"begin; SELECT set_config('sakupage.qa_customer_actor',"+lit(separate)+",true);"));
  assert.equal(scalar("SELECT public.sales_authorize_v2("+lit(separate)+","+lit(fixture)+")"),'customer');
  assert.ok(!JSON.parse(scalar("SELECT public.sales_due_sites_v1("+lit(owner)+",'synthetic-hp-customer-qa-20261205')")).items.includes(fixture));
  sql("INSERT INTO public.sales_mail_outbox(site_id,kind,dedupe_key,payload)VALUES("+lit(fixture)+",'synthetic','qa-only','{}');",'42501');
  sql("INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on) SELECT gen_random_uuid(),id,site_id,date_trunc('month',current_date)::date,price,current_date FROM public.sales_contracts WHERE site_id="+lit(fixture)+";",'42501');
 });

 const scheduledRun=uuid(),nextRun=uuid();
 test('global due discovery is owner-only bounded metadata, pagination and new jobs exclude demo-only HPs',()=>{sql(`SELECT public.sales_due_sites_v1(${lit(staff)});`,'42501');sql(`SELECT public.sales_due_sites_v1(${lit(customer)});`,'42501');const r=JSON.parse(scalar(`SELECT public.sales_due_sites_v1(${lit(owner)},NULL,2)`));assert.ok(r.items.length<=2);assert.equal(typeof r.hasMore,'boolean');assert.deepEqual(r.items,[...r.items].sort());sql(`SELECT public.sales_due_sites_v1(${lit(owner)},NULL,6);`,'22023');sql(`BEGIN;SET LOCAL ROLE authenticated;SELECT *FROM public.sales_job_runs;COMMIT;`,'42501');});
 test('scheduler run claim is durable, blocks parallel/unresolved work, replays without second execution and advances cursor atomically',()=>{sql(`SELECT public.sales_job_run_v1(${lit(staff)},${lit(scheduledRun)},'claim');`,'42501');let r=JSON.parse(scalar(`SELECT public.sales_job_run_v1(${lit(owner)},${lit(scheduledRun)},'claim')`));assert.equal(r.replayed,false);assert.equal(r.after,null);assert.equal(JSON.parse(scalar(`SELECT public.sales_job_run_v1(${lit(owner)},${lit(scheduledRun)},'claim')`)).replayed,true);sql(`SELECT public.sales_job_run_v1(${lit(owner)},${lit(nextRun)},'claim');`,'PT409');sql(`SELECT public.sales_job_run_v1(${lit(owner)},${lit(scheduledRun)},'complete','{"nextAfter":"synthetic-ledger-a","summary":{"sites":1}}');`);assert.equal(JSON.parse(scalar(`SELECT public.sales_job_run_v1(${lit(owner)},${lit(nextRun)},'claim')`)).after,'synthetic-ledger-a');sql(`SELECT public.sales_job_run_v1(${lit(owner)},${lit(nextRun)},'unknown','{"nextAfter":null,"summary":{"sites":0}}');`);sql(`SELECT public.sales_job_run_v1(${lit(owner)},${lit(uuid())},'claim');`,'PT409');sql(`UPDATE public.sales_job_runs SET state='completed'WHERE id=${lit(nextRun)};`,'42501');sql(`DELETE FROM public.sales_job_runs WHERE id=${lit(scheduledRun)};`,'42501');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-domain-v1-preview.sql'),'utf8'));
 const domainContract=uuid(),domainSite='synthetic-domain-a',domainName='synthetic-sakupage-test.com';
 sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,created_at,last_updated_at)VALUES('${domainSite}','${domainSite}','Synthetic domain','${domainSite}','cafe','cafe','cafe','contracted','contracted','draft','synthetic-ca',current_date,current_date);INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)VALUES(${lit(domainContract)},'${domainSite}','synthetic-ca','active',current_date-interval'7 months',${j(price)},${j({domain1:domainName})},'{}','{}','seti_domainFixture',now(),now(),${lit(owner)});INSERT INTO public.sales_contract_evidence(id,contract_id,actor_id,document,sha256)VALUES(${lit(uuid())},${lit(domainContract)},${lit(owner)},'{}',repeat('a',64));`);
 const domain=(action,input,revision,actor=owner,request=uuid(),fail)=>sql(`SELECT public.sales_domain_command_v1(${lit(actor)},'${domainSite}',${lit(action)},${j(input)},${lit(request)},${revision},clock_timestamp(),${lit(session)});`,fail);
 test('domain request/approval require owner MFA, established exact HP contract and revision; estimates are not purchase authority',()=>{domain('request',{contractId:domainContract,reason:'Synthetic request'},0,staff,uuid(),'42501');domain('request',{contractId:domainContract,reason:'Synthetic request'},0);domain('approve',{domain:domainName,registrationEstimateYen:2600,renewalEstimateYen:1200,quoteAt:new Date().toISOString(),reason:'Synthetic quote'},1,owner,uuid(),'22023');const request=uuid(),input={domain:domainName,registrationEstimateYen:1500,renewalEstimateYen:1500,quoteAt:new Date().toISOString(),reason:'Synthetic estimate approval'};domain('approve',input,1,owner,request);domain('approve',input,1,owner,request);assert.equal(scalar(`SELECT revision FROM public.sales_domains WHERE site_id='${domainSite}'`),'2');const r=JSON.parse(scalar(`SELECT public.sales_domain_read_v1(${lit(customer)},'${domainSite}')`));assert.equal(r.item.state,'approved');assert.equal(r.externalVerified,false);assert.equal(r.purchaseAuthorized,false);assert.equal(r.item.renewalEnabled,false);sql(`SELECT public.sales_domain_read_v1(${lit(foreign)},'${domainSite}');`,'42501');sql('BEGIN;SET LOCAL ROLE authenticated;SELECT *FROM public.sales_domains;COMMIT;','42501');domain('stop_renewal',{reason:'stale'},1,owner,uuid(),'PT409');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-domain-resubmission-v1-preview.sql'),'utf8'));
 test('domain resubmission is gated by exact unavailable candidates and scopes approval to the replacement set',()=>{
  const site='synthetic-domain-resubmit',contractId=uuid(),old=['old-a.com','old-b.com','old-c.com'],next=['new-a.com','new-b.com','new-c.com'];
  sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,created_at,last_updated_at)
   VALUES(${lit(site)},${lit(site)},'Synthetic replacement',${lit(site)},'cafe','cafe','cafe','contracted','contracted','draft','synthetic-ca',current_date,current_date);
   INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)
   VALUES(${lit(contractId)},${lit(site)},'synthetic-ca','active',current_date,${j(price)},${j({domain1:old[0],domain2:old[1],domain3:old[2]})},
   '{}','{}','seti_domainResubmit',now(),now(),${lit(owner)});
   INSERT INTO public.sales_domains(site_id,contract_id,state) VALUES(${lit(site)},${lit(contractId)},'requested');`);
  const mutate=(actor,act,rev,list,key=uuid())=>`SELECT public.sales_domain_candidates_v1(${lit(actor)},${lit(site)},${lit(act)},${rev},
   ARRAY[${list.map(lit).join(',')}],${lit(key)},clock_timestamp(),${lit(session)})`;
  const approve=hostname=>`SELECT public.sales_domain_command_v1(${lit(owner)},${lit(site)},'approve',
   ${j({domain:hostname,registrationEstimateYen:1500,renewalEstimateYen:1500,quoteAt:new Date().toISOString(),reason:'Synthetic quote'})},
   ${lit(uuid())},3,clock_timestamp(),${lit(session)})`;
  sql(mutate(customer,'resubmit',1,next)+';','PT409');
  sql(mutate(owner,'unavailable',1,next)+';','PT409');
  assert.equal(JSON.parse(scalar(mutate(owner,'unavailable',1,old))).revision,2);
  sql(mutate(foreign,'resubmit',2,next)+';','42501');
  const retry=mutate(customer,'resubmit',2,next);
  assert.equal(JSON.parse(scalar(retry)).revision,3);
  assert.equal(JSON.parse(scalar(retry)).revision,3);
  sql(approve(old[0])+';','22023');
  assert.equal(JSON.parse(scalar(approve(next[0]))).purchaseAuthorized,false);
  assert.equal(scalar(`SELECT count(*) FROM public.sales_mail_outbox WHERE site_id=${lit(site)} AND kind='domain_candidates_resubmitted'`),'1');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-domain-connection-v1-preview.sql'),'utf8'));
 test('domain routing requires exact connection receipt and published live contract, and denies direct callers',()=>{
  const route=`SELECT public.sales_public_domain_connection_v1(NULL,'${domainName}')`;
  const absent=()=>assert.equal(scalar(`SELECT (${route}) IS NULL`),'true');
  const time=new Date(Date.now()-60_000).toISOString();
  const record=(actor,revision,domain)=>`SELECT public.sales_record_domain_connection_v1(${lit(actor)},'${domainSite}',${revision},'${domain}',
   ${lit(time)},${lit(time)},${lit(time)},current_date+60,clock_timestamp(),${lit(session)})`;
  absent();
  sql(record(staff,2,domainName)+';','42501');
  sql(record(owner,1,domainName)+';','PT409');
  sql(record(owner,2,'wrong-example.com')+';','PT409');
  assert.equal(JSON.parse(scalar(record(owner,2,domainName))).replayed,false);
  assert.equal(JSON.parse(scalar(record(owner,2,domainName))).replayed,true);
  absent();
  sql(`UPDATE public.demo_sites SET publish_status='published' WHERE id='${domainSite}';`);
  assert.deepEqual(JSON.parse(scalar(route)),{siteId:domainSite,domain:domainName,slug:domainSite});
  sql('BEGIN;SET LOCAL ROLE authenticated;'+route+';COMMIT;','42501');
  sql(`UPDATE public.demo_sites SET publish_status='suspended' WHERE id='${domainSite}';`);
  absent();
  sql(`UPDATE public.demo_sites SET publish_status='published' WHERE id='${domainSite}';`);
  assert.equal(scalar(`SELECT (${route}) IS NOT NULL`),'true');
 });
 test('contract end marks only its domain renewal stop pending, repeats safely and retains final claims/evidence',()=>{sql(`UPDATE public.sales_contracts SET state='cancellation_requested',ended_on=(date_trunc('month',current_date)-interval'1 day')::date,end_kind='voluntary',revision=revision+1 WHERE id=${lit(domainContract)};`);assert.equal(scalar(`SELECT public.sales_public_domain_connection_v1('${domainSite}',NULL) IS NULL`),'true');const id=uuid(),q=`SELECT public.sales_lifecycle_tick_v2(${lit(owner)},'${domainSite}',${lit(domainContract)},2,${lit(id)});`;sql(q);sql(q);const r=JSON.parse(scalar(`SELECT public.sales_domain_read_v1(${lit(owner)},'${domainSite}')`));assert.equal(r.item.state,'renewal_stopped');assert.equal(r.item.externalStopPending,true);assert.equal(r.item.revision,3);assert.equal(scalar(`SELECT count(*)FROM public.sales_contract_evidence WHERE contract_id=${lit(domainContract)}`),'1');assert.equal(scalar(`SELECT state FROM public.sales_contracts WHERE id=${lit(domainContract)}`),'ended');});
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-scheduler-recovery-v2-preview.sql'),'utf8'));
 test('scheduler review is append-only and only a reviewed terminal-unknown run releases the v2 claim barrier',()=>{
  const request=uuid(),retry=uuid();
  const review=(actor,run,req,reason)=>`SELECT public.sales_job_review_v2(${lit(actor)},${lit(run)},${lit(req)},${lit(reason)})`;
  const claim=`SELECT public.sales_job_run_v2(${lit(owner)},${lit(retry)},'claim')`;
  const retained=scalar(`SELECT to_jsonb(j) FROM public.sales_job_runs j WHERE id=${lit(nextRun)}`);
  sql(claim+';','PT409');
  sql(review(staff,nextRun,request,'Synthetic review')+';','42501');
  sql(review(owner,scheduledRun,request,'Synthetic review')+';','PT409');
  sql(`BEGIN;SET LOCAL ROLE authenticated;${review(owner,nextRun,request,'Synthetic review')};COMMIT;`,'42501');
  const insert=review(owner,nextRun,request,'Synthetic review');
  const receipt=scalar(insert);
  assert.equal(JSON.parse(receipt).saved,true);
  assert.equal(scalar(insert),receipt);
  sql(review(owner,nextRun,request,'Changed')+';','PT409');
  assert.equal(scalar(`SELECT to_jsonb(j) FROM public.sales_job_runs j WHERE id=${lit(nextRun)}`),retained);
  sql('BEGIN;SET LOCAL ROLE service_role;DELETE FROM public.sales_job_run_reviews;COMMIT;','42501');
  assert.deepEqual(JSON.parse(scalar(`SELECT public.sales_unresolved_runs_v2(${lit(owner)})`)),[]);
  const resumed=JSON.parse(scalar(claim));
  assert.equal(resumed.after,'synthetic-ledger-a');
  assert.equal(resumed.replayed,false);
  sql(review(owner,retry,uuid(),'Synthetic review')+';','PT409');
  sql(`SELECT public.sales_job_run_v2(${lit(owner)},${lit(uuid())},'claim');`,'PT409');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-content-retention-v1.LOCAL.sql'),'utf8'));
 const expired='synthetic-retention-ended',demo='synthetic-retention-demo',retentionContract=uuid(),retentionInvoice=uuid(),hold=uuid(),eraseRequest=uuid();
 const fixtureContent=j({basicInfo:{storeName:'Synthetic retention'},photos:[]});
 const restoreContent=`INSERT INTO public.store_content(site_id,content,updated_at)VALUES(${lit(expired)},${fixtureContent},now()-interval'130 days');
 INSERT INTO public.photos(id,site_id,slot,url,storage_path)VALUES('retention-expired-photo',${lit(expired)},'hero','https://fixture.invalid/image','shared-fixture.jpg');
 INSERT INTO public.hp_product_image_catalog(site_id)VALUES(${lit(expired)});`;
 sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,created_at,last_updated_at)
 SELECT s,s,'Synthetic retention',s,'cafe','cafe','cafe',case when s=${lit(expired)} then 'contracted' else 'considering' end,
 case when s=${lit(expired)} then 'contracted' else 'demo' end,'draft',case when s=${lit(expired)} then 'synthetic-ca' end,current_date-200,current_date-130
 FROM unnest(array[${lit(expired)},${lit(demo)}]) s;
 INSERT INTO saku_retention_lab.fixtures VALUES(${lit(expired)}),(${lit(demo)});
 ${restoreContent}
 INSERT INTO public.photos(id,site_id,slot,url,storage_path,updated_at)VALUES('retention-demo-photo',${lit(demo)},'hero','https://fixture.invalid/image','shared-fixture.jpg',now()-interval'130 days');
 INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,ended_on,end_kind,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)
 VALUES(${lit(retentionContract)},${lit(expired)},'synthetic-ca','ended',current_date-320,current_date-125,'voluntary',${j(price)},'{}','{}','{}','seti_retentionFixture',now(),now(),${lit(owner)});
 INSERT INTO public.sales_contract_evidence(id,contract_id,actor_id,document,sha256)
 VALUES(${lit(uuid())},${lit(retentionContract)},${lit(owner)},'{}',repeat('a',64));
 INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on,arrears_confirmed_at)
 VALUES(${lit(retentionInvoice)},${lit(retentionContract)},${lit(expired)},date_trunc('month',current_date-125)::date,${j(price)},current_date-90,now());
 INSERT INTO public.sales_support_tickets(id,site_id,customer_id,created_by,category,subject)
 VALUES(${lit(uuid())},${lit(expired)},'synthetic-ca',${lit(customer)},'billing','Synthetic retention evidence');`);
 const evalRetention=(site=expired)=>JSON.parse(scalar(`SELECT saku_retention_lab.evaluate(${lit(site)},clock_timestamp())`)).state;
 const queue=`SELECT saku_retention_lab.queue_notice(${lit(owner)},${lit(expired)},clock_timestamp()-interval'9 days',clock_timestamp(),${lit(session)})`;
 const erase=(req=eraseRequest,site=expired)=>`SELECT saku_retention_lab.erase(${lit(owner)},${lit(site)},${lit(retentionContract)},${lit(req)},clock_timestamp(),clock_timestamp(),${lit(session)})`;
 const placeHold=()=>sql(`INSERT INTO public.sales_application_links(id,site_id,token_hash,recipient_email,issued_by)
  VALUES(${lit(hold)},${lit(expired)},encode(sha256(convert_to(${lit(hold)},'UTF8')),'hex'),'synthetic-retention@example.invalid',${lit(owner)});`);
 let retentionMail;
 test('bounded retention candidates classify ended and demo fixtures, generate one synthetic notice and require delivery evidence',()=>{
  sql(`SELECT saku_retention_lab.candidates(${lit(staff)},NULL,10,clock_timestamp());`,'42501');
  sql(`BEGIN;SET LOCAL ROLE service_role;SELECT saku_retention_lab.evaluate(${lit(expired)},clock_timestamp());COMMIT;`,'42501');
  assert.equal(evalRetention(),'notice_due');
  assert.equal(evalRetention(demo),'demo_review');
  const candidates=JSON.parse(scalar(`SELECT saku_retention_lab.candidates(${lit(owner)},NULL,1,clock_timestamp())`));
  assert.equal(candidates.items.length,1);
  assert.equal(candidates.nextAfter,demo);
  sql(erase()+';','PT409');
  sql(erase(uuid(),demo)+';','PT409');
  retentionMail=scalar(queue);
  assert.equal(scalar(queue),retentionMail);
  assert.equal(evalRetention(),'notice_pending');
  assert.equal(scalar(`SELECT count(*) FROM public.sales_mail_outbox WHERE site_id=${lit(expired)} AND kind='content_retention_notice'`),'1');
  assert.match(scalar(`SELECT payload->>'subject' FROM public.sales_mail_outbox WHERE id=${lit(retentionMail)}`),/保存期限/);
  sql(erase()+';','PT409');
 });
 test('locked erasure rechecks valid applications, removes only candidate HP content and records an immutable audit trail',()=>{
  sql(`INSERT INTO public.sales_mail_dispatches(id,outbox_id,actor_id,envelope,envelope_sha,state,provider_ref,resolved_at)
   VALUES(${lit(uuid())},${lit(retentionMail)},${lit(owner)},'{"testOnly":true}',repeat('a',64),'accepted',${lit(uuid())},clock_timestamp()-interval'8 days');
   UPDATE public.sales_mail_outbox SET state='sent' WHERE id=${lit(retentionMail)};`);
  assert.equal(evalRetention(),'content_review');
  placeHold();
  assert.equal(evalRetention(),'protected');
  sql(erase()+';','PT409');
  assert.equal(scalar(`SELECT count(*) FROM public.store_content WHERE site_id=${lit(expired)}`),'1');
  sql(`UPDATE public.sales_application_links SET revoked_at=now() WHERE id=${lit(hold)};`);
  const finance=`SELECT jsonb_build_array(
   (SELECT to_jsonb(c) FROM public.sales_contracts c WHERE c.id=${lit(retentionContract)}),
   (SELECT to_jsonb(i) FROM public.sales_invoices i WHERE i.id=${lit(retentionInvoice)}),
   (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) FROM public.sales_documents d WHERE site_id=${lit(expired)}),
   (SELECT to_jsonb(e) FROM public.sales_contract_evidence e WHERE contract_id=${lit(retentionContract)}),
   (SELECT to_jsonb(c) FROM public.customers c WHERE id='synthetic-ca'),
   (SELECT to_jsonb(t) FROM public.sales_support_tickets t WHERE site_id=${lit(expired)})
  )`;
  const protectedBefore=scalar(finance);
  assert.equal(JSON.parse(scalar(erase())).replayed,false);
  assert.equal(JSON.parse(scalar(erase())).replayed,true);
  assert.equal(scalar(finance),protectedBefore);
  for(const table of ['store_content','photos','hp_product_image_catalog']){
   assert.equal(scalar(`SELECT count(*) FROM public.${table} WHERE site_id=${lit(expired)}`),'0');
  }
  assert.equal(scalar("SELECT count(*) FROM public.photos WHERE id='retention-demo-photo'"),'1');
  assert.equal(scalar(`SELECT count(*) FROM public.sales_audit WHERE site_id=${lit(expired)} AND action='retention_content_deleted'`),'1');
  sql(erase(uuid())+';','PT409');
  sql(`DELETE FROM saku_retention_lab.tombstones WHERE site_id=${lit(expired)};`,'42501');
 });
 test('stale snapshot content is scrubbed by the independently captured deletion manifest before publication',()=>{
  const asof=new Date().toISOString();
  const manifest=scalar("SELECT jsonb_agg(jsonb_build_object('hpId',site_id,'deletedAt',deleted_at) ORDER BY site_id) FROM saku_retention_lab.tombstones");
  assert.equal(JSON.parse(manifest)[0].hpId,expired);
  sql(restoreContent,'PT409');
  sql(`UPDATE public.demo_sites SET publish_status='published' WHERE id=${lit(expired)};`,'PT409');
  sql(`SELECT saku_retention_lab.scrub_restore('[]',${lit(asof)},${lit(asof)});`,'22023');
  sql(`SELECT saku_retention_lab.scrub_restore(${lit(manifest)},${lit(asof)},'2026-01-01');`,'22023');
  sql(`BEGIN;
   ALTER TABLE public.store_content DISABLE TRIGGER retention_lab_content_write;
   ALTER TABLE public.photos DISABLE TRIGGER retention_lab_photo_write;
   ALTER TABLE public.hp_product_image_catalog DISABLE TRIGGER retention_lab_catalog_write;
   ${restoreContent}
   ALTER TABLE public.store_content ENABLE TRIGGER retention_lab_content_write;
   ALTER TABLE public.photos ENABLE TRIGGER retention_lab_photo_write;
   ALTER TABLE public.hp_product_image_catalog ENABLE TRIGGER retention_lab_catalog_write;
   SELECT saku_retention_lab.scrub_restore(${lit(manifest)},${lit(asof)},${lit(asof)});
   COMMIT;`);
  for(const table of ['store_content','photos','hp_product_image_catalog']){
   assert.equal(scalar(`SELECT count(*) FROM public.${table} WHERE site_id=${lit(expired)}`),'0');
  }
  assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(expired)}`),'suspended');
  assert.equal(scalar(`SELECT count(*) FROM public.sales_invoices WHERE id=${lit(retentionInvoice)} AND arrears_confirmed_at IS NOT NULL`),'1');
 });
 test('demo erasure requires an explicit owner command at 90 days and retains prospect history',()=>{
  const req=uuid();
  const command=`SELECT saku_retention_lab.erase(${lit(owner)},${lit(demo)},NULL,${lit(req)},clock_timestamp(),clock_timestamp(),${lit(session)})`;
  sql(`UPDATE public.demo_sites SET last_updated_at=current_date-89,sales_memo='Synthetic prospect history' WHERE id=${lit(demo)};`);
  assert.equal(evalRetention(demo),'retained');
  sql(command+';','PT409');
  sql(`UPDATE public.demo_sites SET last_updated_at=current_date-90 WHERE id=${lit(demo)};`);
  assert.equal(evalRetention(demo),'demo_review');
  assert.equal(JSON.parse(scalar(command)).replayed,false);
  assert.equal(JSON.parse(scalar(command)).replayed,true);
  assert.equal(scalar(`SELECT sales_memo FROM public.demo_sites WHERE id=${lit(demo)}`),'Synthetic prospect history');
  assert.equal(scalar(`SELECT count(*) FROM public.photos WHERE site_id=${lit(demo)}`),'0');
  assert.equal(scalar(`SELECT details->>'policy' FROM public.sales_audit WHERE site_id=${lit(demo)} AND action='retention_content_deleted'`),'demo_90_days');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-stripe-inbox-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-stripe-dispatch-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-stripe-outcomes-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-stripe-autopay-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-stripe-reconcile-worker-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-stripe-customer-payment-v1-preview.sql'),'utf8'));
 test('Stripe signed-inbox receipt is idempotent and payment reconciliation pins the invoice amount and customer',()=>{
  const account='acct_syntheticInbox',event='evt_syntheticInbox',intent='pi_syntheticInbox',attempt=uuid(),invoice=uuid();
  const inbox=(object=intent)=>`SELECT public.sales_record_stripe_inbox_v1(${lit(account)},${lit(event)},'payment_intent.succeeded',${lit(object)})`;
  const protectedLedger=scalar('SELECT count(*) FROM public.sales_payment_events');
  assert.equal(JSON.parse(scalar(inbox())).replayed,false);
  assert.equal(JSON.parse(scalar(inbox())).replayed,true);
  assert.equal(scalar('SELECT count(*) FROM public.sales_payment_events'),protectedLedger);
  sql(inbox('pi_otherSynthetic')+';','PT409');
  sql(`BEGIN;SET LOCAL ROLE authenticated;${inbox()};COMMIT;`,'42501');
  sql('BEGIN;SET LOCAL ROLE service_role;DELETE FROM saku_ledger_private.stripe_sandbox_inbox_v1;COMMIT;','42501');
  sql(`INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on)
   VALUES(${lit(invoice)},${lit(nativeContract)},${lit(setupSite)},'2040-01-01',${j(price)},'2040-02-20');
   INSERT INTO public.sales_payment_attempts(id,actor_id,invoice_id,sequence,kind,state,amount_yen,method_revision,idempotency_key)
   VALUES(${lit(attempt)},${lit(owner)},${lit(invoice)},1,'manual','pending',3278,1,'saku-v2:'||${lit(attempt)});`);
  const claim=(op,id,proof='clock_timestamp()')=>`SELECT public.sales_claim_stripe_dispatch_v1(
   ${lit(owner)},${lit(op)},${lit(id)},${proof},${lit(session)})`;
  sql(claim('payment',attempt,"clock_timestamp()-interval'6 minutes'")+';','42501');
  assert.equal(JSON.parse(scalar(claim('payment',attempt))).outcome,'blocked');
  sql(`UPDATE public.sales_payment_attempts SET method_revision=(SELECT method_revision FROM public.sales_contracts
   WHERE id=${lit(nativeContract)}) WHERE id=${lit(attempt)};`);
  assert.equal(JSON.parse(scalar(claim('payment',attempt))).data.customer,setupProof.customer_ref);
  assert.deepEqual(JSON.parse(scalar(claim('payment',attempt))),{outcome:'replayed'});
  const dispatched=`SELECT public.sales_record_stripe_dispatch_v1(${lit(owner)},'payment',${lit(attempt)},'submitted',${lit(intent)},'succeeded')`;
  assert.equal(JSON.parse(scalar(dispatched)).saved,true);
  assert.equal(scalar(dispatched),scalar(dispatched));
  const reconcile=(actor=owner,c=setupProof.customer_ref,amount=3278)=>`SELECT public.sales_apply_stripe_payment_success_v1(
   ${lit(actor)},${lit(account)},${lit(event)},${lit(attempt)},${lit(intent)},${lit(c)},${amount})`;
  sql(reconcile(staff)+';','42501');
  sql(reconcile(owner,'cus_foreignSynthetic')+';','PT409');
  sql(reconcile(owner,setupProof.customer_ref,10)+';','PT409');
  const contractBefore=scalar(`SELECT to_jsonb(c) FROM public.sales_contracts c WHERE id=${lit(nativeContract)}`);
  assert.equal(JSON.parse(scalar(reconcile())).saved,true);
  assert.equal(JSON.parse(scalar(reconcile())).replayed,true);
  assert.equal(scalar(`SELECT paid_yen FROM public.sales_invoices WHERE id=${lit(invoice)}`),'3278');
  assert.equal(scalar(`SELECT to_jsonb(c) FROM public.sales_contracts c WHERE id=${lit(nativeContract)}`),contractBefore);
  const refund=uuid();
  sql(`SELECT public.sales_request_refund_v3(${lit(owner)},${lit(setupSite)},${lit(invoice)},
   (SELECT id FROM public.sales_payment_events WHERE event_id=${lit(event)}),100,'Synthetic refund',
   ${lit(refund)},(SELECT revision FROM public.sales_invoices WHERE id=${lit(invoice)}),clock_timestamp(),${lit(session)});`);
  const refundDispatch=JSON.parse(scalar(claim('refund',refund)));
  assert.equal(refundDispatch.data.intentId,intent);
  assert.equal(refundDispatch.data.originalAttemptId,attempt);
  assert.equal(JSON.parse(scalar(claim('refund',refund))).outcome,'replayed');
  sql(`SELECT public.sales_record_stripe_dispatch_v1(${lit(owner)},'refund',${lit(refund)},'submitted','re_syntheticInbox','pending');
   SELECT public.sales_record_stripe_inbox_v1(${lit(account)},'evt_syntheticRefund','refund.updated','re_syntheticInbox');`);
  const lookup=(actor=owner)=>`SELECT public.sales_stripe_reconcile_context_v1(${lit(actor)},${lit(account)},'evt_syntheticRefund')`;
  sql(lookup(staff)+';','42501');
  assert.equal(JSON.parse(scalar(lookup())).binding.originalAttemptId,attempt);
  const applyRefund=amount=>`SELECT public.sales_apply_stripe_refund_v1(${lit(owner)},${lit(account)},'evt_syntheticRefund',
   ${lit(refund)},'re_syntheticInbox',${lit(intent)},${lit(setupProof.customer_ref)},${amount},'succeeded')`;
  sql(applyRefund(99)+';','PT409');
  assert.equal(JSON.parse(scalar(applyRefund(100))).saved,true);
  assert.equal(JSON.parse(scalar(applyRefund(100))).replayed,true);
  assert.equal(scalar(`SELECT refunded_yen||':'||credited_yen FROM public.sales_invoices WHERE id=${lit(invoice)}`),'100:100');
  sql('BEGIN;SET LOCAL ROLE service_role;DELETE FROM saku_ledger_private.stripe_dispatch_claims_v1;COMMIT;','42501');
 });
 test('Stripe definitive final decline reaches arrears once and only signed test outcome can apply',()=>{
  const invoice=uuid(),attempt=uuid(),account='acct_syntheticInbox';
  sql(`INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on)
   VALUES(${lit(invoice)},${lit(nativeContract)},${lit(setupSite)},'2020-01-01',${j(price)},'2020-02-20');
   INSERT INTO public.sales_payment_attempts(id,actor_id,invoice_id,sequence,kind,state,amount_yen,method_revision,idempotency_key)
   SELECT ${lit(attempt)},${lit(owner)},${lit(invoice)},1,'retry_2','pending',3278,method_revision,'saku-v2:'||${lit(attempt)}
   FROM public.sales_contracts WHERE id=${lit(nativeContract)};`);
  const claim=JSON.parse(scalar(`SELECT public.sales_claim_stripe_dispatch_v1(${lit(owner)},'payment',${lit(attempt)},NULL,NULL)`));
  assert.equal(claim.outcome,'claimed');
  const failed=`SELECT public.sales_apply_stripe_payment_failure_v1(${lit(owner)},${lit(account)},'evt_finalSynthetic',
   ${lit(attempt)},'pi_finalSynthetic',${lit(setupProof.customer_ref)},3278,false)`;
  sql(failed+';','PT409');
  sql(`SELECT public.sales_record_stripe_inbox_v1(${lit(account)},'evt_finalSynthetic','payment_intent.payment_failed','pi_finalSynthetic');`);
  assert.equal(JSON.parse(scalar(failed)).saved,true);
  assert.equal(JSON.parse(scalar(failed)).replayed,true);
  assert.equal(scalar(`SELECT arrears_confirmed_at IS NOT NULL AND paid_yen=0 FROM public.sales_invoices WHERE id=${lit(invoice)}`),'true');
  sql(`SELECT public.sales_stripe_autopay_due_v1(${lit(staff)});`,'42501');
  assert.ok(JSON.parse(scalar(`SELECT public.sales_stripe_autopay_due_v1(${lit(owner)})`)).length<=5);
 });
 test('customer Stripe payment keeps one reservation across reload and excludes operator attempts',()=>{
  const invoice=uuid(),attempt=uuid(),ownerAttempt=uuid(),actor=setupProof.actor_id;
  sql(`INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on)
   VALUES(${lit(invoice)},${lit(nativeContract)},${lit(setupSite)},'2020-02-01',${j(price)},'2020-03-20');`);
  const pay=(action,who=actor,id=attempt,intent='pi_customerSynthetic')=>`SELECT public.sales_stripe_customer_payment_v1(
   ${lit(who)},${lit(setupSite)},${lit(invoice)},${id===null?'NULL':lit(id)},1,${lit(action)},
   ${lit(intent)},'requires_action')`;
  sql(pay('start')+';','PT409');
  sql(`UPDATE public.sales_invoices SET arrears_confirmed_at=clock_timestamp() WHERE id=${lit(invoice)};`);
  sql(pay('start',owner)+';','42501');
  sql(pay('start',foreign)+';','42501');
  assert.equal(JSON.parse(scalar(pay('start'))).outcome,'claimed');
  assert.equal(JSON.parse(scalar(pay('start'))).outcome,'unknown');
  sql(`SELECT public.sales_request_payment_v2(${lit(owner)},${lit(invoice)},'manual',${lit(ownerAttempt)},
   (SELECT revision FROM public.sales_invoices WHERE id=${lit(invoice)}));`,'PT409');
  assert.equal(JSON.parse(scalar(pay('record'))).intentId,'pi_customerSynthetic');
  sql(pay('record',actor,attempt,'pi_distinctSynthetic')+';','PT409');
  const resumed=JSON.parse(scalar(pay('resume',actor,null)));
  assert.equal(resumed.attemptId,attempt);
  assert.equal(resumed.intentId,'pi_customerSynthetic');
  assert.equal(resumed.amountYen,3278);
  assert.equal(scalar(`SELECT count(*) FROM public.sales_payment_attempts WHERE invoice_id=${lit(invoice)}`),'1');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-cash-summary-v1-preview.sql'),'utf8'));
 test('cash summary is owner-only and includes only confirmed cash movements in the JST period',()=>{
  const result=(actor,range='NULL,NULL')=>`SELECT public.sales_cash_summary_v1(${lit(actor)},${range})`;
  sql(result(staff)+';','42501');
  sql(`BEGIN;SET LOCAL ROLE authenticated;${result(owner)};COMMIT;`,'42501');
  sql(result(owner,"'2026-01-01',NULL")+';','22023');
  const totals=JSON.parse(scalar(result(owner)));
  assert.ok(BigInt(totals.receivedYen)>0n);
  assert.ok(BigInt(totals.refundedYen)>0n);
  assert.equal(BigInt(totals.netReceivedYen),BigInt(totals.receivedYen)-BigInt(totals.refundedYen));
  const today="(clock_timestamp() at time zone 'Asia/Tokyo')::date";
  assert.deepEqual(JSON.parse(scalar(result(owner,`${today},${today}`))),totals);
  assert.deepEqual(JSON.parse(scalar(result(owner,"'1900-01-01','1900-12-31'"))),
   {receivedYen:'0',refundedYen:'0',netReceivedYen:'0'});
 });
 test('Stripe inbox reconciliation leases are owner-only, bounded and never requeue a saved result',()=>{
  const account='acct_syntheticInbox',other='acct_syntheticOther',first=uuid(),second=uuid();
  const claim=(actor,acct,lease)=>`SELECT public.sales_claim_stripe_reconcile_v1(${lit(actor)},${lit(acct)},${lit(lease)})`;
  const finish=(event,lease,outcome)=>`SELECT public.sales_finish_stripe_reconcile_v1(${lit(owner)},${lit(account)},${lit(event)},${lit(lease)},${lit(outcome)})`;
  sql(claim(staff,account,first)+';','42501');
  sql(`BEGIN;SET LOCAL ROLE authenticated;${claim(owner,account,first)};COMMIT;`,'42501');
  assert.deepEqual(JSON.parse(scalar(claim(owner,other,first))),[]);
  sql(`SELECT public.sales_record_stripe_inbox_v1(${lit(account)},'evt_processingOnly','payment_intent.processing','pi_syntheticInbox');`);
  const events=JSON.parse(scalar(claim(owner,account,first)));
  assert.deepEqual(events,['evt_finalSynthetic','evt_syntheticInbox','evt_syntheticRefund']);
  assert.deepEqual(JSON.parse(scalar(claim(owner,account,second))),[]);
  assert.equal(scalar(finish('evt_syntheticInbox',second,'saved')),'false');
  assert.equal(scalar(finish('evt_syntheticInbox',first,'saved')),'true');
  assert.equal(scalar(finish('evt_syntheticRefund',first,'retry')),'true');
  sql("UPDATE saku_ledger_private.stripe_reconcile_jobs_v1 SET due_at=clock_timestamp()-interval'1 second' WHERE state IN('deferred','running');");
  assert.deepEqual(JSON.parse(scalar(claim(owner,account,second))),['evt_finalSynthetic','evt_syntheticRefund']);
  assert.equal(scalar(finish('evt_syntheticRefund',first,'saved')),'false');
  assert.equal(scalar(finish('evt_syntheticRefund',second,'review')),'true');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-arrears-operator-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-arrears-collection-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-emergency-moderation-v1-preview.sql'),'utf8'));
 test('arrears index is staff-scoped and canonical suspension requires both channels before paid owner resume',()=>{
  const site='synthetic-arrears-operator',contract=uuid(),notice=uuid(),noticeRequest=uuid(),resumeRequest=uuid();
  sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,current_staff_id,created_at,last_updated_at)
    VALUES(${lit(site)},${lit(site)},'Synthetic arrears',${lit(site)},'cafe','cafe','cafe','contracted','contracted','published','synthetic-ca',${lit(staff)},current_date,current_date);
   INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)
    VALUES(${lit(contract)},${lit(site)},'synthetic-ca','active','2021-01-01',${j(price)},'{}','{}','{}','seti_arrearsOperator',now(),now(),${lit(owner)});
   INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on,arrears_confirmed_at)
    SELECT gen_random_uuid(),${lit(contract)},${lit(site)},m::date,${j(price)},m::date+20,now()
    FROM generate_series('2021-01-01'::date,'2021-03-01'::date,interval'1 month') m;`);
  const list=actor=>`SELECT public.sales_arrears_index_v1(${lit(actor)},'suspend')`;
  assert.ok(JSON.parse(scalar(list(staff))).items.some(row=>row.id===site&&row.amount==='9834'));
  sql(list(foreign)+';','42501');
  const op=(action,request=uuid(),actor=owner,contractId=contract)=>`SELECT public.sales_arrears_operation_v1(${lit(actor)},${lit(site)},${lit(contractId)},${lit(action)},
   ${['notice','suspend'].includes(action)?lit(notice):'NULL'},${action==='notice'?"'suspend'":'NULL'},'Synthetic reason',${lit(request)},1,clock_timestamp(),${lit(session)})`;
  sql(op('notice',uuid(),staff)+';','42501');
  sql(op('notice',uuid(),owner,uuid())+';','PT409');
  assert.equal(JSON.parse(scalar(op('notice',noticeRequest))).saved,true);
  assert.equal(JSON.parse(scalar(op('notice',noticeRequest))).replayed,true);
  sql(op('suspend')+';','PT409');
  sql(`UPDATE public.sales_notices SET email_sent_at=clock_timestamp()-interval'9 days',portal_published_at=clock_timestamp()-interval'6 days' WHERE id=${lit(notice)};`);
  sql(op('suspend')+';','PT409');
  sql(`UPDATE public.sales_notices SET portal_published_at=clock_timestamp()-interval'8 days' WHERE id=${lit(notice)};`);
  assert.equal(JSON.parse(scalar(op('suspend'))).saved,true);
  assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(site)}`),'suspended');
  sql(op('resume')+';','PT409');
  sql(`UPDATE public.sales_invoices SET paid_yen=3278 WHERE site_id=${lit(site)};`);
  assert.equal(JSON.parse(scalar(op('resume',resumeRequest))).saved,true);
  assert.equal(JSON.parse(scalar(op('resume',resumeRequest))).replayed,true);
  assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(site)}`),'published');
  test('collection notes retain promises and distinguish real settlement from operator status',()=>{
   const invoice=scalar(`SELECT id FROM public.sales_invoices WHERE site_id=${lit(site)} ORDER BY period LIMIT 1`);
   const noteId=uuid(),promiseId=uuid();
   const write=(actor,id,previous,step,promise='NULL')=>`SELECT public.sales_collection_note_v1(${lit(actor)},${lit(site)},
    ${lit(invoice)},${lit(id)},${previous?lit(previous):'NULL'},${lit(step)},${promise},'Synthetic collection note')`;
   const view=actor=>`SELECT public.sales_collection_view_v1(${lit(actor)},${lit(site)})`;
   assert.equal(JSON.parse(scalar(view(staff))).items.find(row=>row.id===invoice).state,'collected');
   sql(view(customer)+';','42501');
   sql(write(owner,noteId,null,'contacted')+';','PT409');
   sql(`UPDATE public.sales_invoices SET paid_yen=0 WHERE id=${lit(invoice)};`);
   sql(write(staff,uuid(),null,'abandoned')+';','42501');
   assert.equal(JSON.parse(scalar(write(staff,noteId,null,'contacted'))).saved,true);
   assert.equal(JSON.parse(scalar(write(staff,noteId,null,'contacted'))).replayed,true);
   sql(write(owner,uuid(),null,'contacted')+';','PT409');
   assert.equal(JSON.parse(scalar(write(owner,promiseId,noteId,'promised','current_date+2'))).saved,true);
   const saved=JSON.parse(scalar(view(owner))).items.find(row=>row.id===invoice);
   assert.equal(saved.state,'promised');
   assert.equal(saved.balanceYen,3278);
   assert.deepEqual(saved.history.map(row=>row.step),['promised','contacted']);
   sql(`UPDATE public.sales_invoices SET paid_yen=1000 WHERE id=${lit(invoice)};`);
   assert.equal(JSON.parse(scalar(view(owner))).items.find(row=>row.id===invoice).state,'partial');
   sql(`UPDATE public.sales_invoices SET paid_yen=3278 WHERE id=${lit(invoice)};`);
  });
  test('emergency stop and force end require fresh owner and retain ledger history',()=>{
   const request=uuid();
   const emergency=(actor,action,id=request)=>`SELECT public.sales_emergency_moderation_v1(${lit(actor)},
    ${lit(site)},${lit(contract)},1,${lit(action)},'security','Synthetic security incident',${lit(id)},clock_timestamp(),${lit(session)})`;
   sql(emergency(staff,'emergency_force_end')+';','42501');
   assert.equal(JSON.parse(scalar(emergency(owner,'emergency_force_end'))).saved,true);
   assert.equal(JSON.parse(scalar(emergency(owner,'emergency_force_end'))).replayed,true);
   assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(site)}`),'suspended');
   assert.equal(scalar(`SELECT count(*) FROM public.sales_invoices WHERE site_id=${lit(site)}`),'3');
   assert.equal(scalar(`SELECT count(*) FROM public.sales_mail_outbox WHERE dedupe_key=${lit(request)}||':emergency'`),'1');
   sql(`SELECT public.sales_ledger_command_v2(${lit(owner)},${lit(site)},'force_withdraw','{"reason":"Synthetic withdrawal"}',${lit(uuid())},2);`,'PT409');
  });
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-operator-directory-v1-preview.sql'),'utf8'));
 test('operator directory search is scoped, routes metadata by area and never emits application secrets',()=>{
  const list=(actor,area,search='')=>`SELECT public.sales_operator_directory_v1(${lit(actor)},${lit(area)},${lit(search)},'all','name')`;
  sql(list(customer,'contracts')+';','42501');
  sql(list(staff,'domains')+';','42501');
  assert.equal(JSON.parse(scalar(list(staff,'contracts','Synthetic arrears'))).items[0].id,'synthetic-arrears-operator');
  assert.equal(JSON.parse(scalar(list(staff,'contracts','Synthetic domain'))).items.length,0);
  assert.equal(JSON.parse(scalar(list(owner,'domains','Synthetic domain'))).items[0].domainState,'renewal_stopped');
  assert.ok(JSON.parse(scalar(list(owner,'contracts','customer@example.invalid'))).items.length>0);
  const worklist=JSON.parse(scalar(list(owner,'applications')));
  assert.ok(worklist.items.length>0);
  assert.ok(worklist.items.every(row=>row.token_hash===undefined&&row.recipient_email===undefined&&row.draft===undefined));
  const mail=JSON.parse(scalar(list(owner,'mail','Synthetic arrears')));
  assert.ok(mail.items.filter(row=>row.siteId==='synthetic-arrears-operator').length>=2);
  assert.ok(mail.items.every(row=>row.payload===undefined&&row.dedupe_key===undefined));
  const kpi=actor=>`SELECT public.sales_operator_dashboard_v1(${lit(actor)})`;
  sql(kpi(customer)+';','42501');
  const owned=JSON.parse(scalar(kpi(owner))),assigned=JSON.parse(scalar(kpi(staff)));
  assert.equal(owned.role,'owner');
  assert.equal(assigned.role,'staff');
  assert.ok(owned.active>=assigned.active);
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-financial-report-v1-preview.sql'),'utf8'));
 test('financial report keeps actual expense, estimates, cash and fiscal corrections separate',()=>{
  const active='synthetic-arrears-operator',id=uuid(),estimate=uuid();
  const record=(actor,key,basis,amount,cash,paid)=>`SELECT public.sales_record_cost_fact_v1(${lit(actor)},${lit(key)},${lit(active)},'2021-01-01',
   'hosting',${lit(basis)},${amount},${cash},${paid},'Synthetic accounting fixture')`;
  const report=(actor,to="'2021-01-31'")=>`SELECT public.sales_financial_report_v1(${lit(actor)},'2021-01-01',${to},${lit(active)})`;
  sql(report(staff)+';','42501');
  sql(report(owner,"'2021-01-28'")+';','22023');
  assert.equal(JSON.parse(scalar(report(owner))).profitYen,null);
  assert.equal(JSON.parse(scalar(record(owner,id,'actual',980,900,"'2021-01-10'"))).saved,true);
  assert.equal(JSON.parse(scalar(record(owner,id,'actual',980,900,"'2021-01-10'"))).saved,true);
  sql(record(owner,id,'actual',981,900,"'2021-01-10'")+';','PT409');
  sql(record(owner,estimate,'estimate',120,0,'NULL')+';');
  const totals=JSON.parse(scalar(report(owner)));
  assert.equal(totals.billedNetYen,'2980');
  assert.equal(totals.recordedCostYen,'980');
  assert.equal(totals.estimatedCostYen,'120');
  assert.equal(totals.recordedExpenseYen,'900');
  assert.equal(totals.profitYen,'2000');
  const invoice=scalar(`SELECT id FROM public.sales_invoices WHERE site_id=${lit(active)} and period='2021-01-01'`);
  sql(`UPDATE public.sales_invoices SET credited_yen=1 WHERE id=${lit(invoice)};`);
  assert.equal(JSON.parse(scalar(report(owner))).profitYen,null);
  sql(`UPDATE public.sales_invoices SET credited_yen=0 WHERE id=${lit(invoice)};`);
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-cost-source-v1-preview.sql'),'utf8'));
 test('confirmed costs are recorded once and allocated across 12 JST accounting months',()=>{
  const event=scalar("SELECT id FROM public.sales_payment_events WHERE event_id='evt_syntheticInbox'");
  const fees=actor=>`SELECT public.sales_stripe_fee_candidates_v1(${lit(actor)})`;
  sql(fees(staff)+';','42501');
  assert.ok(JSON.parse(scalar(fees(owner))).some(candidate=>candidate.eventId===event));
  const fee=amount=>`SELECT public.sales_record_stripe_fee_v1(${lit(owner)},${lit(event)},'pi_syntheticInbox','txn_syntheticInbox',${amount},'2021-04-01T15:00Z')`;
  assert.equal(scalar(fee(108)),'true');
  assert.equal(scalar(fee(108)),'true');
  sql(fee(109)+';','PT409');
  assert.equal(scalar("SELECT count(*) FROM saku_ledger_private.sales_cost_facts_v1 WHERE description='Stripe verified charge fee' AND paid_on='2021-04-02'"),'1');
  const annual=(ref='receipt-annual-fixture',paid='2021-03-23')=>`SELECT public.sales_record_domain_annual_cost_v1(
   ${lit(owner)},${lit(domainSite)},${lit(domainName)},${lit(ref)},'2021-04-14',${lit(paid)},2500,clock_timestamp(),${lit(session)})`;
  assert.equal(scalar(annual()),'true');
  assert.equal(scalar(annual()),'true');
  sql(annual('receipt-other-fixture')+';','PT409');
  assert.equal(scalar(`SELECT concat_ws(',',count(*),sum(amount_yen),sum(cash_yen),max(paid_on),max(amount_yen),min(amount_yen))
   FROM saku_ledger_private.sales_cost_facts_v1 WHERE site_id=${lit(domainSite)} AND description='Confirmed annual domain cost'`),
   '12,2500,2500,2021-03-23,209,208');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-emergency-edit-hold-v1-preview.sql'),'utf8'));
 test('emergency editing hold blocks writes and release retains publication suspension',()=>{
  const site='synthetic-arrears-operator';
  const current=`FROM public.sales_contracts WHERE site_id=${lit(site)} ORDER BY created_at DESC,id DESC LIMIT 1`;
  const change=(actor,held,request)=>`SELECT public.sales_emergency_edit_hold_v1(${lit(actor)},${lit(site)},
   (SELECT id ${current}),(SELECT revision ${current}),${held},'Synthetic edit restriction',${lit(request)},clock_timestamp(),${lit(session)})`;
  const hold=change(owner,true,uuid()),write=`INSERT INTO public.store_content(site_id,content) VALUES(${lit(site)},'{}')
   ON CONFLICT(site_id) DO UPDATE SET content='{"basicInfo":{"concept":"Synthetic edit"}}';`;
  sql(change(staff,true,uuid())+';','42501');
  assert.equal(JSON.parse(scalar(hold)).saved,true);
  assert.equal(JSON.parse(scalar(hold)).replayed,true);
  assert.equal(scalar(`SELECT public.sales_customer_edit_held_v1(${lit(customer)},${lit(site)})`),'true');
  sql(write,'PT423');
  sql(`INSERT INTO public.photos(id,site_id,slot,url) VALUES('held-test-photo',${lit(site)},'hero','https://fixture.invalid/held');`,'PT423');
  sql(`UPDATE public.demo_sites SET publish_status='published' WHERE id=${lit(site)};`,'PT423');
  assert.equal(JSON.parse(scalar(change(owner,false,uuid()))).saved,true);
  sql(write);
  assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(site)}`),'suspended');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-customer-publication-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-publication-required-inputs-v1-preview.sql'),'utf8'));
 test('customer can publish saved HP without a domain after contract, never through operator suspension',()=>{
  const site='synthetic-publish-fixture',contract=uuid();
  sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,publish_status,customer_id,created_at,last_updated_at)
   VALUES(${lit(site)},${lit(site)},'Synthetic publication',${lit(site)},'cafe','cafe','cafe','contracted','contracted','draft','synthetic-ca',current_date,current_date);
   INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)
   VALUES(${lit(contract)},${lit(site)},'synthetic-ca','active',current_date-2,${j(price)},'{}','{}','{}','seti_publishFixture',now(),now(),${lit(owner)});
   INSERT INTO public.store_content(site_id,content)VALUES(${lit(site)},'{"basicInfo":{"concept":"Fixture"}}');`);
  const rev=`(SELECT updated_at FROM public.store_content WHERE site_id=${lit(site)})`;
  const cmd=(actor=customer,visible=true,revision=rev)=>`SELECT public.sales_customer_publication_v1(${lit(actor)},${lit(site)},${visible},${revision})`;
  sql(cmd(foreign)+';','42501');
  sql(`UPDATE public.demo_sites SET store_name='' WHERE id=${lit(site)};`);
  const setName=actor=>`SELECT public.sales_customer_fill_store_name_v1(${lit(actor)},${lit(site)},'Synthetic corrected name')`;
  sql(setName(foreign)+';','42501');
  assert.equal(scalar(setName(customer)),'true');
  sql(setName(customer)+';','PT409');
  sql(cmd(customer,true,"'2000-01-01'")+';','PT409');
  sql(cmd()+';','PT422');
  const complete={basicInfo:{phone:'03-0000-0000',address:'Synthetic address',weekendHours:'11:00–14:00',closedDays:'不定休'},
   photos:{},topics:[],product:{version:1,visibility:{},chef:{},categories:[],menuDetails:{},newsDetails:{},conceptPhotos:[],spacePhotos:[],
    heroPhotos:[{id:'fv-fixture',url:'/shared-fv/cafe-1.webp',alt:'Fixture',position:'50% 50%'}],recommendedIds:['menu-fixture']},
   menus:[{id:'menu-fixture',name:'Synthetic recommendation',visible:true}]};
  sql(`UPDATE public.store_content SET content=${j(complete)} WHERE site_id=${lit(site)};`);
  assert.equal(JSON.parse(scalar(cmd())).slug,site);
  assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(site)}`),'published');
  sql(`UPDATE public.store_content SET content=content #- '{basicInfo,phone}' WHERE site_id=${lit(site)};`,'PT422');
  assert.equal(scalar(`SELECT content#>>'{basicInfo,phone}' FROM public.store_content WHERE site_id=${lit(site)}`),'03-0000-0000');
  sql(`DELETE FROM public.store_content WHERE site_id=${lit(site)};`,'PT422');
  assert.equal(scalar(`SELECT publish_status FROM public.demo_sites WHERE id=${lit(site)}`),'published');
  assert.equal(JSON.parse(scalar(cmd(customer,false,'NULL'))).visible,false);
  sql(`UPDATE public.store_content SET content=content #- '{basicInfo,phone}' WHERE site_id=${lit(site)};`);
  sql(`UPDATE public.demo_sites SET publish_status='suspended' WHERE id=${lit(site)};`);
  sql(cmd()+';','PT409');
  sql(`UPDATE public.demo_sites SET publish_status='draft' WHERE id=${lit(site)};
   UPDATE public.sales_contracts SET state='cancellation_requested',ended_on=current_date-1,end_kind='voluntary' WHERE id=${lit(contract)};`);
  sql(cmd()+';','PT409');
 });

 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-publication-versions-v2-preview.sql'),'utf8'));
 test('published version survives incomplete and stale edits, and refresh replaces the verified revision',()=>{
  const site='synthetic-publish-fixture', target=lit(site);
  const restore="UPDATE public.demo_sites SET publish_status='draft' WHERE id="+target+
   "; UPDATE public.sales_contracts SET state='active',ended_on=null,end_kind=null WHERE site_id="+target+
   " AND state='cancellation_requested'; UPDATE public.store_content SET content=jsonb_set(content,'{basicInfo,phone}',to_jsonb('baseline'::text)),updated_at=clock_timestamp() WHERE site_id="+target+";";
  sql(restore);
  const rev="(SELECT updated_at FROM public.store_content WHERE site_id="+target+")";
  const publish=(revision=rev,actor=customer)=>"SELECT public.sales_customer_publication_v2("+lit(actor)+","+target+",true,"+revision+")";
  const phone=()=>scalar("SELECT content#>>'{basicInfo,phone}' FROM public.hp_published_versions WHERE site_id="+target);
  sql(publish(rev,foreign)+';','42501');
  assert.equal(JSON.parse(scalar(publish())).visible,true);
  assert.equal(phone(),'baseline');
  sql("UPDATE public.store_content SET content=content #- '{basicInfo,phone}', updated_at=clock_timestamp() WHERE site_id="+target+";");
  sql(publish()+';','PT422');
  sql("UPDATE public.demo_sites SET publish_status='suspended' WHERE id="+target+"; UPDATE public.demo_sites SET publish_status='published' WHERE id="+target+";");
  assert.equal(phone(),'baseline');
  sql("UPDATE public.store_content SET content=jsonb_set(content,'{basicInfo,phone}',to_jsonb('new'::text)),updated_at=clock_timestamp() WHERE site_id="+target+";");
  sql(publish("'2000-01-01'")+';','PT409');
  assert.equal(phone(),'baseline');
  scalar(publish());
  assert.equal(phone(),'new');
  assert.equal(JSON.parse(scalar("SELECT public.sales_customer_publication_v2("+lit(customer)+","+target+",false,null)")).visible,false);
  assert.equal(phone(),'new');
  sql("DELETE FROM public.store_content WHERE site_id="+target+";");
  assert.equal(scalar("SELECT count(*) FROM public.hp_published_versions WHERE site_id="+target),'0');
  sql("BEGIN; SET LOCAL ROLE authenticated; SELECT * FROM public.hp_published_versions; COMMIT;",'42501');
 });
 for(const part of ['foundation','facts'])sql(fs.readFileSync(path.join(root,`supabase/proposals/service-content-retention-${part}-v1-preview.sql`),'utf8'));
 test('retention assessment is owner-scoped, read-only and returns no customer content or application token',()=>{
  const query=(actor,site)=>`SELECT public.sales_content_retention_facts_v1(${lit(actor)},${lit(site)})`;
  sql(query(staff,expired)+';','42501');
  sql(`BEGIN;SET LOCAL ROLE authenticated;${query(owner,expired)};COMMIT;`,'42501');
  const ended=JSON.parse(scalar(query(owner,expired)));
  assert.equal(ended.siteId,expired);
  assert.equal(ended.facts.contract.state,'ended');
  assert.equal(ended.facts.contract.notice,null);
  assert.equal(ended.facts.application,null);
  assert.ok(!JSON.stringify(ended).includes('synthetic-ca'));
  assert.equal(JSON.parse(scalar(query(owner,demo))).facts.contract.state,'never_contracted');
  sql('BEGIN;SET LOCAL ROLE service_role;DELETE FROM saku_ledger_private.content_retention_tombstones_v1;COMMIT;','42501');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-content-retention-notice-v1-preview.sql'),'utf8'));
 test('Preview retention notice write is owner-reauthenticated, repeatable and does not fabricate delivery',()=>{
  const site='synthetic-retention-notice-only',id=uuid();
  sql(`INSERT INTO public.demo_sites(id,store_id,store_name,store_slug,business_type,template_id,template_type,sales_status,site_contract_status,customer_id,created_at,last_updated_at)
   VALUES(${lit(site)},${lit(site)},'Synthetic notice',${lit(site)},'cafe','cafe','cafe','contracted','contracted','synthetic-ca',current_date-320,current_date-120);
   INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,ended_on,end_kind,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)
   VALUES(${lit(id)},${lit(site)},'synthetic-ca','ended',current_date-320,current_date-125,'voluntary',${j(price)},'{}','{}','{}','seti_retentionNotice',now(),now(),${lit(owner)});`);
  const queue=(actor=owner,proof='clock_timestamp()')=>`SELECT public.sales_prepare_retention_notice_v1(
   ${lit(actor)},${lit(site)},${proof},${lit(session)})`;
  sql(queue(staff)+';','42501');
  sql(queue(owner,"clock_timestamp()-interval'6 minutes'")+';','42501');
  const receipt=JSON.parse(scalar(queue()));
  assert.equal(receipt.replayed,false);
  assert.deepEqual(JSON.parse(scalar(queue())),{...receipt,replayed:true});
  assert.equal(scalar(`SELECT state FROM public.sales_mail_outbox WHERE id=${lit(receipt.outboxId)}`),'pending');
  assert.equal(scalar(`SELECT portal_at IS NULL FROM saku_ledger_private.content_retention_notices_v1 WHERE site_id=${lit(site)}`),'true');
  assert.equal(scalar(`SELECT count(*) FROM saku_ledger_private.content_retention_tombstones_v1 WHERE site_id=${lit(site)}`),'0');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-guest-support-v1-preview.sql'),'utf8'));
 test('guest support protects contact and attachments, replays atomically and limits writes',()=>{
  const id=uuid(),picture='UklGRgAAAABXRUJQ',email='guest@example.invalid';
  const write=(key=id,address=email,body='Synthetic login problem')=>`SELECT public.sales_guest_support_submit_v1(
   ${lit(key)},${lit(address)},'Login fixture',${lit(body)},ARRAY[${lit(picture)}])`;
  const read=(actor,which='NULL',slot='NULL')=>`SELECT public.sales_guest_support_owner_v1(${lit(actor)},${which},${slot})`;
  sql('BEGIN; SET LOCAL ROLE anon; '+write()+'; COMMIT;','42501');
  sql(write(uuid(),'guest@example.com')+';','22023');
  sql('BEGIN; SET LOCAL ROLE service_role; '+write()+'; COMMIT;');
  assert.equal(scalar(write()),'true');
  sql(write(id,email,'Different request')+';','PT409');
  sql(read(staff)+';','42501');
  sql(read(customer,lit(id),'1')+';','42501');
  const item=JSON.parse(scalar(read(owner)))[0];
  assert.equal(item.id,id);
  assert.equal(Object.hasOwn(item,'email'),false);
  assert.equal(JSON.parse(scalar(read(owner,lit(id)))).email,email);
  assert.equal(JSON.parse(scalar(read(owner,lit(id),'1'))),picture);
  sql(write(uuid())+';'+write(uuid())+';');
  sql(write(uuid())+';','PT429');
  assert.equal(scalar(write()),'true');
  sql(`INSERT INTO saku_ledger_private.guest_support_v1(id,email,subject,body,pictures,fingerprint,created_at)
   SELECT gen_random_uuid(),'capacity@example.invalid','Capacity fixture','Fixture','{}',decode('01','hex'),now()-interval'2 days'
   FROM generate_series(1,37);`);
  sql(write(uuid(),'another@example.invalid')+';','PT429');
  assert.equal(scalar(write()),'true');
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-provider-identity-v1-preview.sql'),'utf8'));
 test('issuer changes affect new contracts while original and related documents retain their issuer',()=>{
  const site='synthetic-ledger-a',oldContract=uuid(),newContract=uuid(),key=uuid(),change=uuid();
  const person={entityType:'sole_proprietor',legalName:'Synthetic Owner',address:'Synthetic original address'};
  const company={entityType:'corporation',legalName:'Synthetic Company',address:'Synthetic new address'};
  const set=(actor,id,rev,profile)=>`SELECT public.sales_provider_identity_v1(${lit(actor)},${lit(id)},${rev},
   ${j(profile)},'Synthetic test',clock_timestamp(),${lit(session)})`;
  const doc=(contractId,kind,source)=>`SELECT saku_ledger_private.document_v3(${lit(site)},${lit(contractId)},NULL,${lit(kind)},${lit(source)},'{}')`;
  const issuer=id=>JSON.parse(scalar(`SELECT document->'issuer' FROM public.sales_documents WHERE id=${lit(id)}`));
  const row=id=>scalar(`SELECT document::text||sha256 FROM public.sales_documents WHERE id=${lit(id)}`);
  sql(set(staff,key,0,person)+';','42501');
  sql('BEGIN; SET LOCAL ROLE authenticated; '+set(owner,key,0,person)+'; COMMIT;','42501');
  sql('BEGIN; SET LOCAL ROLE service_role; '+set(owner,key,0,person)+'; COMMIT;');
  assert.equal(JSON.parse(scalar(set(owner,key,0,person))).revision,1);
  for(const id of [oldContract,newContract]){
   sql(`INSERT INTO public.sales_contracts(id,site_id,customer_id,state,start_on,ended_on,end_kind,price,contractor,terms,privacy,setup_ref,setup_verified_at,email_verified_at,acquired_by)
    VALUES(${lit(id)},${lit(site)},'synthetic-ca','ended','2024-01-01','2024-08-31','voluntary',${j(price)},'{}','{}','{}',${lit('seti_'+id)},now(),now(),${lit(owner)});`);
  }
  const original=scalar(doc(oldContract,'contract_confirmation',oldContract)),originalBytes=row(original);
  assert.equal(issuer(original).legalName,person.legalName);
  sql(set(owner,change,0,company)+';','PT409');
  assert.equal(JSON.parse(scalar(set(owner,change,1,company))).revision,2);
  assert.equal(JSON.parse(scalar(set(owner,change,1,company))).revision,2);
  assert.equal(scalar(doc(oldContract,'contract_confirmation',oldContract)),original);
  assert.equal(row(original),originalBytes);
  assert.equal(issuer(scalar(doc(oldContract,'invoice',oldContract))).legalName,person.legalName);
  const invoice=uuid(),receipt=uuid();
  sql(`INSERT INTO public.sales_invoices(id,contract_id,site_id,period,price,due_on)
   VALUES(${lit(invoice)},${lit(oldContract)},${lit(site)},'2024-07-01',${j(price)},'2024-08-20');`);
  const related=scalar(`SELECT saku_ledger_private.document_v3(${lit(site)},${lit(oldContract)},${lit(invoice)},'receipt',${lit(receipt)},'{}')`);
  assert.equal(issuer(related).legalName,person.legalName);
  assert.equal(issuer(scalar(doc(newContract,'contract_confirmation',newContract))).legalName,company.legalName);
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-guest-support-workflow-v1-preview.sql'),'utf8'));
 test('guest workflow is fresh-owner and revision scoped, with immutable history and no mail dispatch',()=>{
  const ticket=scalar("SELECT id FROM saku_ledger_private.guest_support_v1 WHERE email='guest@example.invalid' ORDER BY created_at LIMIT 1");
  const request=uuid();
  const command=(actor=owner,rev=0,state='in_progress',id=request,at='clock_timestamp()')=>
   `SELECT public.sales_guest_support_workflow_v1(${lit(actor)},${lit(ticket)},${at},${lit(session)},
   ${lit(id)},${rev},${lit(state)},'Synthetic reply draft')`;
  const before=scalar('SELECT count(*) FROM public.sales_mail_outbox');
  sql(command(staff)+';','42501');
  sql(command(owner,0,'in_progress',request,"clock_timestamp()-interval'6 minutes'")+';','42501');
  sql(command(owner,0,'waiting_customer')+';','22023');
  sql('BEGIN; SET LOCAL ROLE service_role; '+command()+'; COMMIT;');
  assert.equal(JSON.parse(scalar(command())).revision,1);
  sql(command(owner,0,'closed',uuid())+';','PT409');
  sql(command(owner,0,'closed')+';','PT409');
  assert.equal(JSON.parse(scalar(command(owner,1,'closed',uuid()))).revision,2);
  const view=JSON.parse(scalar(`SELECT public.sales_guest_support_workflow_v1(${lit(owner)},${lit(ticket)},clock_timestamp(),${lit(session)})`));
  assert.equal(view.state,'closed');
  assert.equal(view.history.length,2);
  assert.equal(view.history[1].replyDraft,'Synthetic reply draft');
  assert.equal(scalar('SELECT count(*) FROM public.sales_mail_outbox'),before);
 });
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-image-recovery-fence-v1-preview.sql'),'utf8'));
 sql(fs.readFileSync(path.join(root,'supabase/proposals/service-image-recovery-write-guard-v1-preview.sql'),'utf8'));
 test('durable image recovery fence survives session end and requires review for uncertain work',()=>{
  const remove=uuid(),restore=uuid();
  const action=(id,kind,step,actor=owner,reason='NULL')=>`SELECT public.sales_image_recovery_fence_v1(
   ${lit(actor)},${lit(id)},${lit(kind)},${lit(step)},clock_timestamp(),${lit(session)},${reason})`;
  const run=(...args)=>JSON.parse(scalar(action(...args)));
  const content="UPDATE public.store_content SET content=content WHERE site_id='synthetic-publish-fixture';";
  const catalog="INSERT INTO public.hp_product_image_catalog(site_id) VALUES('synthetic-publish-fixture');";
  const photo="INSERT INTO public.photos(id,site_id,slot,url) VALUES('recovery-write-fixture','synthetic-publish-fixture','hero','https://fixture.invalid/recovery.webp');";
  assert.equal(scalar("SELECT count(*) FROM public.hp_product_image_catalog WHERE site_id='synthetic-publish-fixture'"),'0');
  sql(action(remove,'reclaim','claim',staff)+';','42501');
  const claim=action(remove,'reclaim','claim');
  sql('BEGIN; SET LOCAL ROLE authenticated; '+claim+'; COMMIT;','42501');
  sql('BEGIN; SET LOCAL ROLE service_role; '+claim+'; COMMIT;');
  assert.deepEqual(run(remove,'reclaim','claim'),{state:'running',acquired:false});
  assert.equal(run(restore,'restore','claim').state,'blocked');
  for(const write of [content,catalog,photo])sql(write,'PT423');
  assert.equal(run(remove,'reclaim','unknown').state,'unknown');
  const status=actor=>`SELECT public.sales_image_recovery_status_v1(${lit(actor)},clock_timestamp(),${lit(session)})`;
  sql(status(staff)+';','42501');
  sql('BEGIN; SET LOCAL ROLE authenticated; '+status(owner)+'; COMMIT;','42501');
  sql(status(owner).replace('clock_timestamp()', "clock_timestamp()-interval'6 minutes'")+';','42501');
  const held=JSON.parse(scalar(status(owner)));
  assert.equal(held.id,remove);
  assert.equal(held.state,'unknown');
  assert.equal(run(restore,'restore','claim').state,'blocked');
  for(const write of [content,catalog,photo])sql(write,'PT423');
  sql(action(remove,'reclaim','complete')+';','PT409');
  assert.equal(run(remove,'reclaim','review',owner,lit('Fixture readback independently checked')).state,'reviewed');
  assert.deepEqual(run(restore,'restore','claim'),{state:'running',acquired:true});
  assert.equal(run(restore,'restore','complete').state,'complete');
  assert.equal(scalar(`(${status(owner)}) IS NULL`),'true');
  for(const write of [content,catalog,photo])sql(write);
 });
 test('migration reapply fails atomically, no tables/RPC overwritten',()=>sql(fs.readFileSync(path.join(root,'supabase/proposals/service-ledger-v2-preview.sql'),'utf8'),'42P06'));
}catch(e){checks.push({name:e.message,pass:false});console.log('STOP '+e.message);process.exitCode=1;}
fs.writeFileSync(path.join(lab,'results.json'),JSON.stringify({localOnly:true,networkListener:false,checks,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length},null,2));console.log('RESULTS '+lab);
