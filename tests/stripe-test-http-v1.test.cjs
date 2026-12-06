const {test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./load-ts.cjs');
const {createStripeTestHttpV1}=load('src/lib/service-ledger/stripe-test-http-v1.ts'),{StripeTestPayments}=load('src/lib/service-ledger/stripe-test.ts'),config={key:'sk_test_synthetic',accountId:'acct_synthetic',apiVersion:'2026-11-18.endive'},response=v=>new Response(JSON.stringify(v)),request='synthetic_customer_request_20261202';
function fake({account='acct_synthetic',live=false,fail=false}={}){const calls=[],fetch=async(url,options)=>{calls.push({url,options});if(url.endsWith('/v1/account'))return response({object:'account',id:account});if(url.endsWith('/v1/balance'))return response({object:'balance',livemode:live});if(fail)return new Response('private provider error',{status:500});return response({object:'customer',id:'cus_synthetic',livemode:false,metadata:{account_id:'synthetic-account'}});};return{calls,fetch};}
test('Stripe HTTP proves own account/test mode, pins version and preserves encoded metadata/idempotency',async()=>{const f=fake(),sdk=new StripeTestPayments(config.key,createStripeTestHttpV1(config,f.fetch)),r=await sdk.createCustomer('synthetic-account',request);assert.equal(r.customerId,'cus_synthetic');assert.equal(f.calls.length,3);assert.ok(f.calls.every(c=>c.url.startsWith('https://api.stripe.com/v1/')&&c.options.redirect==='error'&&c.options.headers['Stripe-Version']===config.apiVersion));const last=f.calls[2];assert.equal(last.options.headers['Idempotency-Key'],request);assert.equal(new URLSearchParams(last.options.body).get('metadata[account_id]'),'synthetic-account');});
test('Stripe wrong account/live proof cannot reach a POST, and live keys are refused before IO',async()=>{for(const options of [{account:'acct_foreign'},{live:true}]){const f=fake(options),send=createStripeTestHttpV1(config,f.fetch);await assert.rejects(send('POST','/v1/customers',{'metadata[account_id]':'synthetic'},{Authorization:'Bearer '+config.key,'Idempotency-Key':request}));assert.equal(f.calls.filter(c=>c.options.method==='POST').length,0);}assert.throws(()=>createStripeTestHttpV1({...config,key:'sk_live_forbidden'},fake().fetch));});
test('Stripe denies Billing/Invoicing/raw-card fields/account header override and URL injection before IO',async()=>{const f=fake(),send=createStripeTestHttpV1(config,f.fetch),headers={Authorization:'Bearer '+config.key,'Idempotency-Key':request};for(const [path,fields,extra]of [['/v1/invoices',{},{}],['/v1/customers',{'metadata[account_id]':'synthetic','card[number]':'forbidden'},{}],['https://foreign.invalid',{},{}],['/v1/customers',{'metadata[account_id]':'synthetic'},{'Stripe-Account':'acct_foreign'}]])await assert.rejects(send('POST',path,fields,{...headers,...extra}));assert.equal(f.calls.length,0);});
test('Stripe proof is cached per fixed key/account transport, not repeated or shared across credentials',async()=>{const f=fake(),send=createStripeTestHttpV1(config,f.fetch);await Promise.all([send('GET','/v1/customers/cus_first',{}, {Authorization:'Bearer '+config.key}),send('GET','/v1/customers/cus_second',{}, {Authorization:'Bearer '+config.key})]);assert.equal(f.calls.filter(c=>c.url.endsWith('/v1/account')).length,1);assert.equal(f.calls.filter(c=>c.url.endsWith('/v1/balance')).length,1);assert.equal(f.calls.length,4);});
test('Stripe uncertain mutation has one HTTP attempt, sanitized error and no automatic retry',async()=>{const f=fake({fail:true}),sdk=new StripeTestPayments(config.key,createStripeTestHttpV1(config,f.fetch));await assert.rejects(sdk.createCustomer('synthetic-account',request),/UNKNOWN_RECONCILE/);assert.equal(f.calls.filter(c=>c.options.method==='POST').length,1);});
test('a restricted sandbox key passes all adapter layers and a restricted live key is refused',async()=>{
 const f=fake(),key='rk_test_synthetic';
 const sdk=new StripeTestPayments(key,createStripeTestHttpV1({...config,key},f.fetch));
 assert.equal((await sdk.createCustomer('synthetic-account',request)).customerId,'cus_synthetic');
 assert.equal(f.calls.length,3);
 assert.ok(f.calls.every(call=>call.options.headers.Authorization==='Bearer '+key));
 assert.throws(()=>createStripeTestHttpV1({...config,key:'rk_live_synthetic'},f.fetch),/CONFIGURATION/);
 assert.equal(f.calls.length,3);
});

test('Endive setup creation sends one card allow-list entry and rejects an alternate method before IO',async()=>{
 const f=fake(),send=createStripeTestHttpV1(config,f.fetch);
 const headers={Authorization:'Bearer '+config.key,'Idempotency-Key':request};
 const fields={customer:'cus_synthetic',usage:'off_session','metadata[hp_id]':'synthetic'};
 await assert.rejects(send('POST','/v1/setup_intents',{...fields,'allowed_payment_method_types[0]':'link'},headers));
 await assert.rejects(send('POST','/v1/setup_intents',{...fields,'payment_method_types[0]':'card'},headers));
 assert.equal(f.calls.length,0);
 await send('POST','/v1/setup_intents',{...fields,'allowed_payment_method_types[0]':'card'},headers);
 assert.deepEqual(new URLSearchParams(f.calls.at(-1).options.body).getAll('allowed_payment_method_types[0]'),['card']);
});
