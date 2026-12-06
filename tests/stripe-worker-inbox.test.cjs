const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createHmac}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
const {load}=require('./load-ts.cjs');
const {default:worker}=load('workers/stripe-sandbox/inbox.ts');
const {signControl}=load('src/lib/media/control-auth.ts');
const secret='whsec_fixtureOnly';

test('Stripe Worker uses a durable exact receipt before acknowledgement',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(require.resolve('../workers/stripe-sandbox/schema.sql'),'utf8'));
 const readSecret='fixture-only-distinct-inbox-read-signing-key';
 const env={STRIPE_INBOX_ENABLED:'true',STRIPE_TEST_WEBHOOK_SECRET:secret,STRIPE_INBOX_READ_SECRET:readSecret,STRIPE_INBOX:{
  prepare(sql){return{bind(...params){return{
   async run(){db.prepare(sql).run(...params);return{success:true};},
   async first(){return db.prepare(sql).get(...params)??null;},
   async all(){return{success:true,results:db.prepare(sql).all(...params)};},
  };}};},
 }};
 function request({live=false,object='pi_fixture',signed=true}={}){
  const raw=JSON.stringify({id:'evt_fixture',object:'event',type:'payment_intent.succeeded',livemode:live,
   data:{object:{id:object,object:'payment_intent',livemode:live,billing_details:{name:'must not be stored'}}}});
  const stamp=Math.floor(Date.now()/1000);
  const digest=createHmac('sha256',secret).update(stamp+'.'+raw).digest('hex');
  return new Request('https://fixture.invalid/api/internal/stripe-sandbox/webhook',{method:'POST',body:raw,
   headers:signed?{'stripe-signature':'t='+stamp+',v1='+digest}:{}});
 }
 assert.equal((await worker.fetch(request(),{...env,STRIPE_INBOX_ENABLED:'false'})).status,503);
 assert.equal((await worker.fetch(request({signed:false}),env)).status,400);
 assert.equal((await worker.fetch(request({live:true}),env)).status,400);
 assert.equal((await worker.fetch(request(),{...env,STRIPE_INBOX:{prepare(){throw Error('quota');}}})).status,503);
 assert.equal((await worker.fetch(request(),env)).status,204);
 assert.equal((await worker.fetch(request(),env)).status,204);
 assert.equal((await worker.fetch(request({object:'pi_other'}),env)).status,409);
 assert.deepEqual(db.prepare('SELECT event_id,event_type,object_id FROM stripe_sandbox_inbox').all().map(row=>({...row})),
  [{event_id:'evt_fixture',event_type:'payment_intent.succeeded',object_id:'pi_fixture'}]);
 const signed=async(cursor,key=readSecret)=>{
  const path='/internal/stripe-inbox/after/'+cursor,time=String(Date.now());
  const signature=await signControl('GET',path,time,new Uint8Array(),key);
  return new Request('https://fixture.invalid'+path,{headers:{'x-media-time':time,'x-media-signature':signature}});
 };
 assert.equal((await worker.fetch(await signed(0,'wrong-fixture-key-with-at-least-32-bytes'),env)).status,403);
 assert.deepEqual(await (await worker.fetch(await signed(0),env)).json(),
  {events:[{cursor:1,eventId:'evt_fixture',type:'payment_intent.succeeded',objectId:'pi_fixture'}]});
 assert.deepEqual(await (await worker.fetch(await signed(1),env)).json(),{events:[]});
 db.close();
});
