'use strict';
const {createHash,createHmac}=require('node:crypto');

const stripe='verify/stripe-payments-sandbox-20261202';
const mail='verify/mail-delivery-20261204';
const {branch:integrated,verifyIntegratedProfile}=require('./integrated-profile.cjs');
const hash=value=>createHash('sha256').update(value).digest('hex');
const supabaseOrigin='https://mesexqltlpybptifwsox.supabase.co';
const publicHashes=new Set([
 'bfa58f4581da3f8b6039636faf207a880508c03db4fdce29646f346f4d89c454',
 '2ff38fbcc19e350a85c25f49b6bb5f88fd58457c66ec631924bd9cfe10eafdc5',
]);
const secretHash='87899722e562d502dc534941472f83a944097812a16a194ce8d5e41d40879573';

async function verifyProviderConnection(env,fetcher=fetch,clock=Date.now){
 const branch=env.VERCEL_GIT_COMMIT_REF;
 if(env.VERCEL_ENV!=='preview'||![stripe,mail,integrated].includes(branch))throw Error('PREVIEW_DATABASE_PROVENANCE');
 if(!env.NEXT_PUBLIC_SUPABASE_URL||!env.NEXT_PUBLIC_SUPABASE_ANON_KEY||!env.SUPABASE_SERVICE_ROLE_KEY){
  throw Error('PREVIEW_DATABASE_SETTINGS_MISSING');
 }
 if(env.NEXT_PUBLIC_SUPABASE_URL!==supabaseOrigin)throw Error('PREVIEW_DATABASE_URL_MISMATCH');
 if(!publicHashes.has(hash(env.NEXT_PUBLIC_SUPABASE_ANON_KEY)))throw Error('PREVIEW_DATABASE_PUBLIC_KEY_MISMATCH');
 if(hash(env.SUPABASE_SERVICE_ROLE_KEY)!==secretHash)throw Error('PREVIEW_DATABASE_SERVER_KEY_MISMATCH');
 if(branch===integrated){
  verifyIntegratedProfile(env);
  const stage=env.SAKUPAGE_INTEGRATED_STAGE;
  if(env.STRIPE_SANDBOX_INBOX_IMPORT_ENABLED==='true')await verifyInbox(env.STRIPE_INBOX_READ_SECRET,fetcher,clock);
  if(stage==='editor-media'||stage==='editor-media-stripe')await verifyEditorMedia(env,fetcher,clock);
  if(env.SALES_DOCUMENT_ORIGINALS_ENABLED==='true'){
   if(env.SALES_DOCUMENT_ORIGINALS_BRANCH!==integrated)throw Error('PREVIEW_DOCUMENT_CONFIGURATION');
   if(env.VERCEL_PROJECT_ID==='prj_0gYnSB9xPMExdtPuthfykVE95GF3'&&env.SALES_STAGE5_BACKUP_ENABLED==='true'){
    await verifyDailyBackupAccess(env,fetcher,clock);
   }else{
    if(stage!=='editor-media-stripe')throw Error('PREVIEW_DOCUMENT_CONFIGURATION');
    await verifyDocumentOriginals(env,fetcher,clock);
   }
  }
  return;
 }
 if(branch===mail){
  if(env.DEMO_DELIVERY_MODE!=='disabled'||env.RESEND_PREVIEW_SEND_ENABLED!=='false'||
   env.RESEND_PREVIEW_SITE_ID!=='synthetic-mail-qa-20261205'||env.DEMO_DELIVERY_DAILY_LIMIT!=='1'||
   !env.RESEND_API_KEY||env.STRIPE_TEST_SECRET_KEY)throw Error('PREVIEW_MAIL_STOP_GUARD');
  return;
 }
 if(env.RESEND_API_KEY||!env.STRIPE_INBOX_READ_SECRET||env.STRIPE_INBOX_READ_SECRET.length<32){
  throw Error('PREVIEW_STRIPE_INBOX_CONFIGURATION');
 }
 await verifyInbox(env.STRIPE_INBOX_READ_SECRET,fetcher,clock);
}

async function verifyDailyBackupAccess(env,fetcher,clock){
 const documents=env.SALES_DOCUMENT_ORIGINALS_ORIGIN;
 const media=env.NEXT_PUBLIC_MEDIA_ORIGIN;
 if(!/^https:\/\/sakupage-documents-stage3-qa\.[a-z0-9-]+\.workers\.dev$/.test(documents??'')||
  !/^https:\/\/sakupage-media-editor-qa\.[a-z0-9-]+\.workers\.dev$/.test(media??''))throw Error('PREVIEW_DAILY_BACKUP_ORIGIN');
 const uuid='00000000-0000-4000-8000-000000000000';
 const site=hash('synthetic-stripe-notice-qa-20261207');
 const documentSuffix='/'+uuid+'/'+hash('preview-connection-proof')+'.pdf';
 const daily='/internal/stage5-backup/generations/qa-daily-v2-2099-12-31/manifest.json';
 const legacy='/internal/stage5-backup/generations/qa-daily-2099-12-31/manifest.json';
 await Promise.all([
  verifySignedMissingRead(media,'/internal/sites/synthetic-hp-customer-qa-20261206/'+uuid+'.webp',
   env.SALES_STAGE5_DAILY_MEDIA_READER_SECRET,fetcher,clock,'PREVIEW_DAILY_MEDIA_PROOF'),
  verifySignedMissingRead(documents,'/internal/private-documents/'+site+documentSuffix,
   env.SALES_STAGE5_DAILY_DOCUMENT_READER_SECRET,fetcher,clock,'PREVIEW_DAILY_DOCUMENT_PROOF'),
  verifySignedMissingRead(documents,daily,env.SALES_STAGE5_DAILY_STORAGE_SECRET,fetcher,clock,'PREVIEW_DAILY_STORAGE_PROOF'),
  verifySignedMissingRead(documents,legacy,env.SALES_STAGE5_DAILY_STORAGE_SECRET,fetcher,clock,'PREVIEW_DAILY_LEGACY_SCOPE',403),
 ]);
}

async function verifyEditorMedia(env,fetcher,clock){
 const origin=env.NEXT_PUBLIC_MEDIA_ORIGIN,secret=env.MEDIA_EDITOR_CONTROL_SECRET;
 if(!/^https:\/\/sakupage-media-editor-qa\.[a-z0-9-]+\.workers\.dev$/.test(origin??'')||!secret||secret.length<32){
  throw Error('PREVIEW_EDITOR_MEDIA_CONFIGURATION');
 }
 const path='/internal/sites/synthetic-hp-customer-qa-20261206/00000000-0000-4000-8000-000000000000.webp';
 await verifySignedMissingRead(origin,path,secret,fetcher,clock,'PREVIEW_EDITOR_MEDIA_PROOF');
}

async function verifyDocumentOriginals(env,fetcher,clock){
 const origin=env.SALES_DOCUMENT_ORIGINALS_ORIGIN,secret=env.SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET;
 if(!/^https:\/\/sakupage-documents-stage3-qa\.[a-z0-9-]+\.workers\.dev$/.test(origin??'')||!secret||secret.length<32){
  throw Error('PREVIEW_DOCUMENT_CONFIGURATION');
 }
 const path='/internal/private-documents/'+'0'.repeat(64)+'/00000000-0000-4000-8000-000000000000/'+'0'.repeat(64)+'.pdf';
 await verifySignedMissingRead(origin,path,secret,fetcher,clock,'PREVIEW_DOCUMENT_PROOF');
}

async function verifySignedMissingRead(origin,path,secret,fetcher,clock,failure,expected=404){
 const time=String(clock());
 const signature=createHmac('sha256',secret).update(['GET',path,time,hash('')].join('\n')).digest('hex');
 async function status(headers){
  const response=await fetcher(origin+path,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers});
  await response.body?.cancel();
  return response.status;
 }
 try{
  if(await status({})!==403||await status({'x-media-time':time,'x-media-signature':signature})!==expected){
   throw Error(failure);
  }
 }catch{throw Error(failure);}
}

async function verifyInbox(secret,fetcher,clock){
 const path='/internal/stripe-inbox/after/0',time=String(clock());
 const signature=createHmac('sha256',secret)
  .update(['GET',path,time,hash('')].join('\n')).digest('hex');
 const response=await fetcher('https://sakupage-stripe-inbox-qa.sakupage-admin.workers.dev'+path,{
  method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
  headers:{'x-media-time':time,'x-media-signature':signature},
 });
 if(response.status!==200||!response.body)throw Error('PREVIEW_STRIPE_INBOX_PROOF');
 const reader=response.body.getReader(),chunks=[];
 let bytes=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   bytes+=value.byteLength;
   if(bytes>20000)throw Error('PREVIEW_STRIPE_INBOX_PROOF');
   chunks.push(value);
  }
 }finally{await reader.cancel().catch(()=>{});}
 const {events}=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!Array.isArray(events)||!events.some(row=>row?.eventId==='evt_1UjUOZPT1YDIDaB1SG9CJUMm'&&
   row.type==='setup_intent.succeeded'&&row.objectId==='seti_1UjUOYPT1YDIDaB1zkbx1L9y')){
  throw Error('PREVIEW_STRIPE_INBOX_PROOF');
 }
}

if(require.main===module){
 verifyProviderConnection(process.env).then(()=>console.log('PASS: dedicated Preview connection proof'))
  .catch(error=>{
   console.error(/^PREVIEW_[A-Z_]+$/.test(error?.message??'')?error.message:'PREVIEW_CONNECTION_FAILED');
   process.exitCode=1;
  });
}
module.exports={verifyProviderConnection,verifyInbox,verifyEditorMedia,verifyDocumentOriginals};
