const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./load-ts.cjs');

test('owner-gated import writes exact receipt and returns cursor only after durable acknowledgement',async t=>{
 const vars={STRIPE_SANDBOX_INBOX_IMPORT_ENABLED:'true',STRIPE_INBOX_ORIGIN:'https://fixture.invalid',STRIPE_INBOX_READ_SECRET:'synthetic'};
 for(const [key,value] of Object.entries(vars)){
  const old=process.env[key];
  process.env[key]=value;
  t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 }
 const calls=[];
 let denied=true,accepted=false;
 class CustomerAccessError extends Error{constructor(status){super();this.status=status;}}
 const {POST}=load('src/app/api/admin/stripe-sandbox/import-inbox/route.ts',{
  '@/lib/api/operator-input':{OperatorInputError:class extends Error{status=400;},readOperatorJson:r=>r.json()},
  '@/lib/customer/server':{CustomerAccessError},
  '@/lib/service-ledger/stripe-sandbox-config':{readStripeInboxImportConfig:()=>({accountId:'acct_fixture',origin:'https://fixture.invalid',secret:'synthetic'})},
  '@/lib/service-ledger/owner-server':{requireFreshLedgerOwner:async()=>{
   if(denied)throw new CustomerAccessError(403);
   return {db:{async rpc(name,args){calls.push([name,args]);return{data:accepted?{saved:true,eventId:'evt_fixture',replayed:true}:null};}}};
  }},
  '@/lib/service-ledger/stripe-inbox-import':{importStripeInboxPage:async(_config,after,save)=>{
   if(!await save({cursor:after+1,eventId:'evt_fixture',type:'setup_intent.succeeded',objectId:'seti_fixture'}))throw Error('unconfirmed');
   return {cursor:after+1,imported:1};
  }},
 });
 const req=body=>new Request('https://fixture.invalid/import',{method:'POST',body:JSON.stringify(body)});
 assert.equal((await POST(req({after:0}))).status,403);
 assert.equal((await POST(req({after:0,unexpected:true}))).status,400);
 assert.equal(calls.length,0);
 denied=false;
 const failure=await POST(req({after:0}));
 assert.equal(failure.status,503);
 assert.deepEqual(await failure.json(),{outcome:'unconfirmed'});
 accepted=true;
 assert.deepEqual(await (await POST(req({after:0}))).json(),{cursor:1,imported:1,testOnly:true});
 assert.deepEqual(calls[1],['sales_record_stripe_inbox_v1',{p_account:'acct_fixture',p_event:'evt_fixture',
  p_type:'setup_intent.succeeded',p_object:'seti_fixture'}]);
});
