'use strict';
const {readFileSync,readdirSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const {verifyProviderConnection}=require('./provider-connection-proof.cjs');
const {scanArtifacts}=require('./scan-artifacts.cjs');
const {branch:integrated,verifyIntegratedProfile}=require('./integrated-profile.cjs');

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
  const bytes=readFileSync(path.join(root,file.path));
  if(createHash('sha256').update(bytes).digest('hex')!==file.sha256){
   if(file.path==='vercel.json'){
    const raw=bytes.toString('utf8');
    const lf=raw.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
    const digest=value=>createHash('sha256').update(value).digest('hex');
    let settings={};
    try{settings=JSON.parse(lf)??{};}catch{}
    console.error('VERIFY_PROVIDER_VERCEL_INPUT '+JSON.stringify({
     exactCompactMatch:digest(bytes)==='6b227f9e9056c8d1e62294e59f5e5248c80b98bcd08bb8f4ecb15e019a598b1b',
     bytes:bytes.length,bom:raw.startsWith('\uFEFF'),validUtf8:Buffer.from(raw).equals(bytes),
     crlf:(raw.match(/\r\n/g)??[]).length,terminalLf:lf.endsWith('\n'),
     normalizedMatches:digest(lf)===file.sha256,
     terminalNormalizedMatches:digest(lf.replace(/\n*$/,'\n'))===file.sha256,
     buildCommandMatches:settings.buildCommand==='node scripts/preview/provider-build.cjs',
     installCommandMatches:settings.installCommand==='npm ci', frameworkMatches:settings.framework==='nextjs',
     gitConfigPresent:Object.hasOwn(settings,'git'),
     otherSettingCount:Object.keys(settings).filter(key=>!['buildCommand','installCommand','framework','git'].includes(key)).length
    }));
   }
   console.error('VERIFY_PROVIDER_HASH_PATH '+file.path);
   throw Error('VERIFY_PROVIDER_HASH');
  }
 }
 const host=p.VERCEL_BRANCH_URL??'';
 if(!/^[a-z0-9-]+-git-[a-z0-9-]+\.vercel\.app$/.test(host))throw Error('VERIFY_PROVIDER_HOST');
 const disabled=['STRIPE_SANDBOX_ENABLED','STRIPE_SANDBOX_DISPATCH_ENABLED',
  'STRIPE_SANDBOX_AUTOPAY_ENABLED','STRIPE_SANDBOX_APPLICATION_ENABLED','RESEND_PREVIEW_SEND_ENABLED','SALES_LEDGER_V2_ENABLED'];
 const profile=p.VERCEL_GIT_COMMIT_REF===integrated?verifyIntegratedProfile(p):null;
 if(!profile&&(disabled.some(key=>p[key]&&p[key]!=='false')||
  (p.DEMO_DELIVERY_MODE&&p.DEMO_DELIVERY_MODE!=='disabled')||
  (p.SAKUPAGE_COMMERCE_MODE&&p.SAKUPAGE_COMMERCE_MODE!=='disabled')))throw Error('VERIFY_PROVIDER_DISABLED_FLAGS');
 await verifyProviderConnection(p);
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
 const result=spawnSync(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'build'],
  {cwd:root,env,stdio:'inherit',windowsHide:true});
 if(result.status!==0)throw Error('VERIFY_PROVIDER_BUILD_FAILED');
 for(const key of ['SUPABASE_SERVICE_ROLE_KEY','STRIPE_TEST_SECRET_KEY','STRIPE_INBOX_READ_SECRET','RESEND_API_KEY']){
  if(p[key])scanArtifacts(root,Buffer.from(p[key]));
 }
 console.log('PASS: protected candidate compiled and secret scan passed');
}

main().catch(error=>{
 console.error(/^(VERIFY|PREVIEW)_[A-Z_]+$/.test(error?.message??'')?error.message:'VERIFY_PROVIDER_BUILD_STOPPED');
 process.exitCode=1;
});
