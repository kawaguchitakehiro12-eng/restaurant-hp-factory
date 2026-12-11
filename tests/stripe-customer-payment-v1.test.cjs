const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./load-ts.cjs');
const {StripeTestPayments}=load('src/lib/service-ledger/stripe-test.ts');
const {createStripeTestHttpV1}=load('src/lib/service-ledger/stripe-test-http-v1.ts');
const {STRIPE_TEST_API_VERSION}=load('src/lib/service-ledger/stripe-test-http.ts');
const attemptId='11111111-1111-4111-8111-111111111111';
const input={attemptId,customer:'cus_fixture',method:'pm_fixture',amountYen:3278,idempotencyKey:'saku-v2:'+attemptId};
const bound={id:'pi_fixture',object:'payment_intent',amount:3278,currency:'jpy',customer:'cus_fixture',
 livemode:false,confirmation_method:'manual',metadata:{attempt_id:attemptId}};
test('customer payment confirms the same intent after action, with account proof and a distinct stable key',async()=>{
 const sent=[];
 let current='requires_action';
 const fetch=async(url,request)=>{
  const path=new URL(url).pathname;
  sent.push({path,method:request.method,body:Object.fromEntries(new URLSearchParams(request.body)),
   idempotency:request.headers['Idempotency-Key']});
  if(path==='/v1/account')return Response.json({id:'acct_fixture',object:'account'});
  if(path==='/v1/balance')return Response.json({object:'balance',livemode:false});
  if(path==='/v1/payment_methods/pm_fixture')return Response.json({id:'pm_fixture',object:'payment_method',
   customer:input.customer,livemode:false,type:'card',card:{brand:'visa',last4:'4242',exp_month:12,exp_year:2030}});
  if(path.endsWith('/confirm'))current='succeeded';
  return Response.json({...bound,status:current});
 };
 const key='rk_test_fixture';
 const client=new StripeTestPayments(key,createStripeTestHttpV1({key,accountId:'acct_fixture',apiVersion:STRIPE_TEST_API_VERSION},fetch));
 assert.equal((await client.startCustomerPayment(input)).status,'requires_action');
 assert.equal((await client.resumeCustomerPayment('pi_fixture',input)).status,'requires_action');
 current='requires_confirmation';
 assert.equal((await client.resumeCustomerPayment('pi_fixture',input)).status,'succeeded');
 assert.equal((await client.resumeCustomerPayment('pi_fixture',input)).status,'succeeded');
 const posts=sent.filter(row=>row.method==='POST');
 assert.deepEqual(posts.map(row=>row.path),['/v1/payment_intents','/v1/payment_intents/pi_fixture/confirm']);
 assert.equal(posts[0].body.confirmation_method,'manual');
 assert.equal(posts[0].body.use_stripe_sdk,'true');
 assert.equal(posts[0].body.off_session,undefined);
 assert.equal(posts[0].body['payment_method_types[0]'],undefined);
 assert.equal(posts[0].body['allowed_payment_method_types[0]'],'card');
 assert.equal(posts[1].idempotency,'saku-customer-resume:'+attemptId);
 assert.deepEqual(posts[1].body,{use_stripe_sdk:'true'});
});
test('customer flow refuses an automatically confirmable intent',async()=>{
 const client=new StripeTestPayments('rk_test_fixture',async()=>({...bound,confirmation_method:'automatic',status:'requires_confirmation'}));
 await assert.rejects(client.resumeCustomerPayment('pi_fixture',input),/NOT_VERIFIED/);
});

test('new customer and scheduled payments refuse non-card methods before creating an intent',async()=>{
 const seen=[];
 const client=new StripeTestPayments('rk_test_fixture',async(method,path)=>{
  seen.push({method,path});
  return {id:input.method,object:'payment_method',customer:input.customer,livemode:false,type:'sepa_debit'};
 });
 await assert.rejects(client.startCustomerPayment(input),/CARD_NOT_VERIFIED/);
 await assert.rejects(client.charge(input),/CARD_NOT_VERIFIED/);
 assert.deepEqual(seen,Array.from({length:2},()=>({method:'GET',path:'/v1/payment_methods/'+input.method})));
});

test('a verified manual card authentication failure can be reconciled as retryable',async()=>{
 const {reconcileStripePaymentFailureV1}=load('src/lib/service-ledger/stripe-payment-reconcile-v1.ts');
 const calls=[];
 const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{saved:true},error:null};}};
 const binding={...input,actorId:attemptId,accountId:'acct_fixture'};
 const event={eventId:'evt_fixture1',type:'payment_intent.payment_failed',objectId:'pi_fixture'};
 const failed={...bound,status:'requires_payment_method',amount_received:0,
  last_payment_error:{type:'invalid_request_error',code:'payment_intent_authentication_failure'}};
 const result=await reconcileStripePaymentFailureV1(db,{retrievePaymentIntent:async()=>failed},binding,event);
 assert.equal(result.outcome,'saved');
 assert.equal(calls[0].name,'sales_apply_stripe_payment_failure_v1');
 assert.equal(calls[0].args.p_retryable,true);
 const unverified=await reconcileStripePaymentFailureV1(db,{retrievePaymentIntent:async()=>({...failed,confirmation_method:'automatic'})},binding,event);
 assert.equal(unverified.outcome,'review');
 assert.equal(calls.length,1);
});