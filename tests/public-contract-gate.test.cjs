const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./load-ts.cjs');
const {contractAllowsPublicSite:visible}=load('src/lib/stores/public-contract-gate.ts');
const contract={state:'cancellation_requested',customer_id:'synthetic-ca',ended_on:'2026-12-31'};
test('store closes at midnight JST even if cancellation processing has not executed',()=>{
 assert.equal(visible(contract,'synthetic-ca',new Date('2026-12-31T14:59:59.999Z')),true);
 assert.equal(visible(contract,'synthetic-ca',new Date('2026-12-31T15:00:00.000Z')),false);
});
test('current customer and a live canonical contract are required for publication',()=>{
 const now=new Date('2026-12-03T03:00:00Z');
 assert.equal(visible({...contract,state:'active',ended_on:null},'synthetic-ca',now),true);
 for(const state of ['pending','ended','cancelled'])assert.equal(visible({...contract,state},'synthetic-ca',now),false);
 assert.equal(visible(contract,'synthetic-cb',now),false);
 assert.equal(visible(null,'synthetic-ca',now),false);
});

test('public reads return the saved version, reject a different customer and never fall back to drafts',async()=>{
 const draft={id:'synthetic-site',customerId:'customer-a',storeName:'draft',siteContractStatus:'contracted',publishStatus:'published',content:{edit:true}};
 const version={customer_id:'customer-a',store_name:'published',template_id:'cafe',template_type:'cafe',content:{published:true},source_revision:'rev'};
 let result=version;
 let reads=0;
 const {readPublicSite}=load('src/lib/stores/public-contract-gate.ts',{
  '@/lib/service-ledger/config':{customerPublicationPreviewEnabled:()=>true,publishedVersionPreviewEnabled:()=>true,ledgerPreviewEnabled:()=>false},
  './hp-product':{productPublicationIssues:()=>[]},
  '@/lib/supabase/admin':{createAdminDbClient:()=>({from(table){
   assert.equal(table,'hp_published_versions');reads++;
   return {select:()=>({eq:()=>({maybeSingle:async()=>({data:result,error:null})})})};
  }})},
 });
 const publicSite=await readPublicSite(draft);
 assert.equal(publicSite.storeName,'published');
 assert.deepEqual(publicSite.content,{published:true});
 assert.equal(await readPublicSite({...draft,publishStatus:'suspended'}),null);
 assert.equal(reads,1);
 assert.equal(await readPublicSite({...draft,customerId:'customer-b'}),null);
 result=null;
 assert.equal(await readPublicSite(draft),null);
});
