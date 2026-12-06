const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./load-ts.cjs');
const {importStripeInboxPage}=load('src/lib/service-ledger/stripe-inbox-import.ts');
const config={origin:'https://sakupage-stripe-inbox-qa.fixture.workers.dev',secret:'local-fixture-key-not-a-production-secret'};
const row={cursor:1,eventId:'evt_fixture',type:'payment_intent.succeeded',objectId:'pi_fixture'};
const page=(...events)=>async()=>Response.json({events});

test('Stripe import validates the whole page before saving and advances only after saves',async()=>{
 const saved=[];
 const save=async receipt=>{saved.push(receipt);return true;};
 await assert.rejects(importStripeInboxPage(config,0,save,page(row,{...row,objectId:'re_wrong',cursor:2})),/RECEIPT/);
 assert.deepEqual(saved,[]);
 await assert.rejects(importStripeInboxPage(config,0,async()=>false,page(row)),/SAVE/);
 assert.deepEqual(await importStripeInboxPage(config,0,save,page({...row,extra:'discarded'})),{cursor:1,imported:1});
 assert.deepEqual(saved,[row]);
 await assert.rejects(importStripeInboxPage({...config,origin:'https://wrong.invalid'},0,save,page(row)),/TARGET/);
});
