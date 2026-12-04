'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),manifest=require('./candidate-files.json');
const branch='verify/service-operations-20261202',origin='https://mesexqltlpybptifwsox.supabase.co';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function verify(){
 if(manifest.files.length!==818||manifest.sourceCommit!=='a9ed82a45637d4e43b9f983720faf0ff62cd6d9e')throw Error('VERIFY_SOURCE_ID');
 for(const f of manifest.files){const p=f.path==='vercel.json'?'.verification/original-vercel.json':f.path;if(hash(fs.readFileSync(path.join(root,p)))!==f.sha256)throw Error('VERIFY_SOURCE_CHANGED');}
 if(fs.readdirSync(root).some(n=>/^\.env(?:\.|$)/i.test(n)&&n!=='.env.example'))throw Error('VERIFY_ENV_FILE');
}
try{
 verify();if(process.argv.includes('--source-check-only')){console.log('PASS: 818_EDITOR_SOURCE_HASHES');return;}
 if(fs.existsSync(path.join(__dirname,'credential-replacement-required.json')))throw Error('VERIFY_CREDENTIAL_REPLACEMENT_REQUIRED');
 const p=process.env;
 if(p.VERCEL_ENV!=='preview'||p.VERCEL_GIT_COMMIT_REF!==branch||p.NEXT_PUBLIC_SUPABASE_URL!==origin)throw Error('VERIFY_PREVIEW_TARGET');
 if(hash(p.NEXT_PUBLIC_SUPABASE_ANON_KEY||'')!=='bfa58f4581da3f8b6039636faf207a880508c03db4fdce29646f346f4d89c454'||hash(p.SUPABASE_SERVICE_ROLE_KEY||'')!=='87899722e562d502dc534941472f83a944097812a16a194ce8d5e41d40879573')throw Error('VERIFY_KEY_PROVENANCE');
 if(p.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED&&p.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED!=='true')throw Error('VERIFY_PRODUCT_FLAG');
 const expected={OPERATOR_ATOMIC_WRITES_ENABLED:'true',DEMO_DELIVERY_MODE:'disabled',MANUAL_BILLING_ENABLED:'false',SALES_OPERATIONS_ENABLED:'false',MEDIA_STORAGE_MODE:'disabled',SAKUPAGE_COMMERCE_MODE:'disabled'};
 for(const [k,v]of Object.entries(expected))if(p[k]!==v)throw Error('VERIFY_FEATURE_FLAGS');
 for(const k of Object.keys(p))if(p[k]&&/^(DATABASE_URL|POSTGRES|SUPABASE_DB_|TWILIO_|RESEND_|STRIPE_|GMO_|R2_|AWS_ACCESS_KEY)/.test(k))throw Error('VERIFY_UNEXPECTED_CREDENTIAL');
 if(!p.VERCEL_BRANCH_URL||!p.VERCEL_BRANCH_URL.endsWith('.vercel.app')||p.VERCEL_BRANCH_URL==='restaurant-hp-factory.vercel.app')throw Error('VERIFY_APP_HOST');
 const app='https://'+p.VERCEL_BRANCH_URL;
 if(new URL(app).host!==p.VERCEL_BRANCH_URL)throw Error('VERIFY_APP_HOST');
 const env={};for(const k of ['PATH','HOME','TMPDIR','TEMP','TMP','CI','VERCEL','VERCEL_ENV','VERCEL_GIT_COMMIT_REF','VERCEL_GIT_COMMIT_SHA'])if(p[k])env[k]=p[k];
 Object.assign(env,expected,{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY:'true',NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED:'true',HP_PRODUCT_WRITES_ENABLED:'true',SALES_LEDGER_V2_ENABLED:'false',OPERATOR_DELTA_WRITES_ENABLED:'true',OPERATOR_MFA_REQUIRED:'true',NEXT_PUBLIC_APP_URL:app,NEXT_PUBLIC_SUPABASE_URL:origin,NEXT_PUBLIC_SUPABASE_ANON_KEY:p.NEXT_PUBLIC_SUPABASE_ANON_KEY,NODE_OPTIONS:'--require "'+path.join(__dirname,'network-guard.cjs').replaceAll('\\','/')+'"'});
 // Authenticated ledger pages must not access Supabase while Next probes them during prerender.
 // Runtime-only Secret is never passed to the Next build process.
 const result=cp.spawnSync(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'build'],{cwd:root,env,stdio:'inherit',windowsHide:true});
 if(result.status!==0)throw Error('VERIFY_NEXT_BUILD_FAILED');
 verify();require('../scripts/preview/scan-artifacts.cjs').scanArtifacts(root,Buffer.from(p.SUPABASE_SERVICE_ROLE_KEY));
 console.log('PASS: EDITOR_FULL_BUILD_RUNTIME_SECRET_EXCLUDED_PREVIEW_ONLY');
}catch(e){console.error(/^VERIFY_[A-Z_]+$/.test(e?.message??'')?e.message:'VERIFY_BUILD_STOPPED');process.exitCode=1;}
