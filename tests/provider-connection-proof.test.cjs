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

test('editor media proof requires an unsigned rejection and a signed zero-write read',async()=>{
 const {verifyEditorMedia}=require('../scripts/preview/provider-connection-proof.cjs');
 const {load}=require('./load-ts.cjs');
 const {default:worker}=load('workers/media/qa-editor.ts');
 const env={NEXT_PUBLIC_MEDIA_ORIGIN:'https://sakupage-media-editor-qa.fixture.workers.dev',
  MEDIA_EDITOR_CONTROL_SECRET:'fixture-editor-key-'.repeat(3),MEDIA_EDITOR_PREVIEW_ENABLED:'true'};
 let reads=0;
 const workerEnv={...env,IMAGES:{async get(key){reads++;assert.match(key,/^sites\/synthetic-hp-customer-qa-20261206\//);return null;}}};
 const fetcher=(url,init)=>{
  assert.equal(init.method,'GET');assert.equal(init.redirect,'error');
  return worker.fetch(new Request(url,init),workerEnv);
 };
 await verifyEditorMedia(env,fetcher,Date.now);
 assert.equal(reads,1);
 await assert.rejects(verifyEditorMedia({...env,MEDIA_EDITOR_CONTROL_SECRET:'different-secret-'.repeat(3)},fetcher,Date.now),/PREVIEW_EDITOR_MEDIA_PROOF/);
 assert.equal(reads,1);
 await assert.rejects(verifyEditorMedia(env,async()=>new Response(null,{status:404}),Date.now),/PREVIEW_EDITOR_MEDIA_PROOF/);
});

test('integrated image operations require the standalone editor phase and its operator directory',()=>{
 const {verifyIntegratedProfile,branch,customerSite}=require('../scripts/preview/integrated-profile.cjs');
 const initial={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:branch,SALES_LEDGER_V2_ENABLED:'true',
  SALES_PUBLIC_CONTRACT_GATE_ENABLED:'true',SALES_CUSTOMER_PUBLICATION_ENABLED:'true',
  SALES_PUBLISHED_VERSIONS_ENABLED:'true',SALES_PUBLISHED_VERSIONS_SITE_ID:customerSite,
  OPERATOR_ATOMIC_WRITES_ENABLED:'true',OPERATOR_MFA_REQUIRED:'true',SAKUPAGE_COMMERCE_MODE:'disabled',
  MEDIA_STORAGE_MODE:'disabled',DEMO_DELIVERY_MODE:'disabled',RESEND_PREVIEW_SEND_ENABLED:'false'};
 const media={...initial,SAKUPAGE_INTEGRATED_STAGE:'editor-media',MEDIA_EDITOR_PREVIEW_ENABLED:'true',
  MEDIA_EDITOR_PUBLIC_ENABLED:'true',NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED:'isolated-preview',
  NEXT_PUBLIC_MEDIA_ORIGIN:'https://sakupage-media-editor-qa.fixture.workers.dev',MEDIA_EDITOR_CONTROL_SECRET:'x'.repeat(32)};
 assert.doesNotThrow(()=>verifyIntegratedProfile(media));
 for(const key of ['MEDIA_EDITOR_RETIREMENT_ENABLED','MEDIA_EDITOR_BACKUP_ENABLED']){
  assert.throws(()=>verifyIntegratedProfile({...initial,[key]:'true'}),/VERIFY_INTEGRATED_EDITOR_MEDIA_CONFIGURATION/);
  assert.throws(()=>verifyIntegratedProfile({...media,[key]:'true'}),/VERIFY_INTEGRATED_EDITOR_MEDIA_CONFIGURATION/);
  assert.doesNotThrow(()=>verifyIntegratedProfile({...media,SALES_ADMIN_DIRECTORY_ENABLED:'true',[key]:'true'}));
 }
});
