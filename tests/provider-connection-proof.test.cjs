const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHmac,createHash}=require('node:crypto');
const {verifyProviderConnection,verifyInbox}=require('../scripts/preview/provider-connection-proof.cjs');

test('connection proof rejects incorrect branch before any network request',async()=>{
 await assert.rejects(verifyProviderConnection({VERCEL_ENV:'production'},()=>assert.fail()),/PROVENANCE/);
});
test('inbox challenge signs the exact read and requires the known receipt',async()=>{
 const secret='fixture-only-signing-key-for-preflight',now=1796515200000;
 const path='/internal/stripe-inbox/after/0';
 const signature=createHmac('sha256',secret).update(['GET',path,String(now),createHash('sha256').digest('hex')].join('\n')).digest('hex');
 await verifyInbox(secret,async(url,request)=>{
  assert.equal(url,'https://sakupage-stripe-inbox-qa.sakupage-admin.workers.dev'+path);
  assert.equal(request.headers['x-media-signature'],signature);
  assert.equal(request.method,'GET');
  return Response.json({events:[{eventId:'evt_1UjUOZPT1YDIDaB1SG9CJUMm',type:'setup_intent.succeeded',objectId:'seti_1UjUOYPT1YDIDaB1zkbx1L9y'}]});
 },()=>now);
 await assert.rejects(verifyInbox(secret,async()=>Response.json({events:[]}),()=>now),/INBOX_PROOF/);
 await assert.rejects(verifyInbox(secret,async()=>new Response(null,{status:403}),()=>now),/INBOX_PROOF/);
});
