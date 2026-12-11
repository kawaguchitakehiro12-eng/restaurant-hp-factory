'use strict';
const {readFileSync,readdirSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const {verifyProviderConnection}=require('./provider-connection-proof.cjs');
const {scanArtifacts}=require('./scan-artifacts.cjs');
const {branch:integrated,verifyIntegratedProfile}=require('./integrated-profile.cjs');

const {stripeApplicationProfile,verifyStripeApplicationAccount}=require('./stripe-application-profile.cjs');

async function main(){
 const root=path.resolve(__dirname,'../..');
 const manifest=JSON.parse(readFileSync(path.join(root,'.verification/provider-source.json'),'utf8'));
 const p=process.env;
 if(manifest.branch!==p.VERCEL_GIT_COMMIT_REF)throw Error('VERIFY_PROVIDER_BRANCH_PROVENANCE');
 if(!Array.isArray(manifest.files)||manifest.files.length<100)throw Error('VERIFY_PROVIDER_MANIFEST');
 if(readdirSync(root).some(name=>/^\.env(?:\.|$)/i.test(name)&&name!=='.env.example'))throw Error('VERIFY_PROVIDER_ENV_FILE');
 for(const file of manifest.files){
  if(typeof file.path!=='string'||! /^[a-zA-Z0-9_./@()\[\] -]+$/.test(file.path)||
   file.path.split('/').some(part=>!part||part==='..'||part==='.'))throw Error('VERIFY_PROVIDER_FILE_PATH');
  if(createHash('sha256').update(readFileSync(path.join(root,file.path))).digest('hex')!==file.sha256){
   if(file.path==='vercel.json'){
    const raw=readFileSync(path.join(root,file.path));
    const diagnostic={bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex')};
    try{
     const config=JSON.parse(raw.toString('utf8'));
     diagnostic.keys=Object.keys(config).filter(key=>['buildCommand','git','framework','installCommand','regions','functions','rewrites','redirects','headers'].includes(key));
     diagnostic.unknownKeys=Object.keys(config).length-diagnostic.keys.length;
     diagnostic.extraKeys=Object.keys(config).filter(key=>!diagnostic.keys.includes(key)&&/^[$a-zA-Z][a-zA-Z0-9_-]{0,28}$/.test(key));
     diagnostic.extraTypes=diagnostic.extraKeys.map(key=>typeof config[key]);
     const known=Object.fromEntries(diagnostic.keys.map(key=>[key,config[key]]));
     diagnostic.knownMatches=createHash('sha256').update(JSON.stringify(known)+'\n').digest('hex')===file.sha256;
     diagnostic.matchesRegion=JSON.stringify(config.regions)==='["hnd1"]';
     diagnostic.trailingLf=raw.at(-1)===10;
    }catch{diagnostic.validJson=false;}
    console.error('VERIFY_PROVIDER_CONFIG_DIAGNOSTIC '+JSON.stringify(diagnostic));
   }
   console.error('VERIFY_PROVIDER_HASH_PATH '+file.path);
   throw Error('VERIFY_PROVIDER_HASH');
  }
 }
 const host=p.VERCEL_BRANCH_URL??'';
 if(!/^[a-z0-9-]+-git-[a-z0-9-]+\.vercel\.app$/.test(host))throw Error('VERIFY_PROVIDER_HOST');
 const disabled=['STRIPE_SANDBOX_ENABLED','STRIPE_SANDBOX_DISPATCH_ENABLED',
  'STRIPE_SANDBOX_AUTOPAY_ENABLED','STRIPE_SANDBOX_APPLICATION_ENABLED','RESEND_PREVIEW_SEND_ENABLED','SALES_LEDGER_V2_ENABLED'];
 const stripeProfile=stripeApplicationProfile(p);
 const profile=p.VERCEL_GIT_COMMIT_REF===integrated?verifyIntegratedProfile(p):stripeProfile;
 if(!profile&&(disabled.some(key=>p[key]&&p[key]!=='false')||
  (p.DEMO_DELIVERY_MODE&&p.DEMO_DELIVERY_MODE!=='disabled')||
  (p.SAKUPAGE_COMMERCE_MODE&&p.SAKUPAGE_COMMERCE_MODE!=='disabled')))throw Error('VERIFY_PROVIDER_DISABLED_FLAGS');
 await verifyProviderConnection(p);
 const contractBuild=Boolean(stripeProfile)||p.SAKUPAGE_INTEGRATED_STAGE==='editor-media-stripe';
 if(contractBuild)await verifyStripeApplicationAccount(p);
 console.log('PASS: dedicated Preview connection proof');
 const env={};
 for(const key of ['PATH','HOME','TMPDIR','TEMP','TMP','CI','VERCEL','VERCEL_ENV','VERCEL_GIT_COMMIT_REF','VERCEL_GIT_COMMIT_SHA']){
  if(p[key])env[key]=p[key];
 }
 Object.assign(env,{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY:'true',
  NEXT_PUBLIC_SUPABASE_URL:p.NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:p.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_APP_URL:'https://'+host,SALES_LEDGER_V2_ENABLED:'false',DEMO_DELIVERY_MODE:'disabled',
  SAKUPAGE_COMMERCE_MODE:'disabled',OPERATOR_MFA_REQUIRED:'true',
  NODE_OPTIONS:'--require '+JSON.stringify(path.join(root,'.verification/network-guard.cjs'))});
 if(profile)Object.assign(env,profile);
 if(contractBuild)env.SAKUPAGE_CONTRACT_PREVIEW_BUILD='true';
 const result=spawnSync(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'build',...(contractBuild?['--webpack']:[])],
  {cwd:root,env,stdio:'inherit',windowsHide:true});
 if(result.status!==0)throw Error('VERIFY_PROVIDER_BUILD_FAILED');
 for(const key of ['SUPABASE_SERVICE_ROLE_KEY','STRIPE_TEST_SECRET_KEY','STRIPE_INBOX_READ_SECRET','RESEND_API_KEY','MEDIA_EDITOR_CONTROL_SECRET','SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET']){
  if(p[key])scanArtifacts(root,Buffer.from(p[key]));
 }
 console.log('PASS: protected candidate compiled and secret scan passed');
}

main().catch(error=>{
 console.error(/^(VERIFY|PREVIEW)_[A-Z_]+$/.test(error?.message??'')?error.message:'VERIFY_PROVIDER_BUILD_STOPPED');
 process.exitCode=1;
});
