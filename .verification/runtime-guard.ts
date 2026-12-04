import {createHash} from 'node:crypto';
const preview='https://mesexqltlpybptifwsox.supabase.co';
let installed=false;
export function install(){
 if(installed)return;
 const e=process.env;
 if(e.VERCEL_ENV!=='preview'||e.VERCEL_GIT_COMMIT_REF!=='verify/service-operations-20261202'||e.NEXT_PUBLIC_SUPABASE_URL!==preview)throw Error('VERIFY_RUNTIME_TARGET');
 // During Next build the private key is deliberately absent; build networking is denied.
 if(e.SUPABASE_SERVICE_ROLE_KEY&&createHash('sha256').update(e.SUPABASE_SERVICE_ROLE_KEY).digest('hex')!=='87899722e562d502dc534941472f83a944097812a16a194ce8d5e41d40879573')throw Error('VERIFY_RUNTIME_KEY');
 // Approved additive RPC is installed only on this exact Preview project. Explicit false rolls back.
 if(e.OPERATOR_DELTA_WRITES_ENABLED&&!['true','false'].includes(e.OPERATOR_DELTA_WRITES_ENABLED))throw Error('VERIFY_DELTA_FLAG');
 e.OPERATOR_DELTA_WRITES_ENABLED??='true';
 // A, B and product-aware V3 were locally verified and applied only to this Preview; external providers remain disabled.
 if(e.SALES_LEDGER_V2_ENABLED&&!['true','false'].includes(e.SALES_LEDGER_V2_ENABLED))throw Error('VERIFY_LEDGER_FLAG');
 e.SALES_LEDGER_V2_ENABLED??='true';
 for(const k of ['HP_PRODUCT_WRITES_ENABLED','NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED','OPERATOR_MFA_REQUIRED']){if(e[k]&&e[k]!=='true')throw Error('VERIFY_PRODUCT_MFA_CONFIGURATION');e[k]='true';}
 if(e.OPERATOR_DELTA_WRITES_ENABLED!=='true')throw Error('VERIFY_PRODUCT_DELTA_REQUIRED');
 if(e.SERVICE_LEDGER_SCHEDULER_ENABLED&&e.SERVICE_LEDGER_SCHEDULER_ENABLED!=='false')throw Error('VERIFY_SCHEDULER_DISABLED');
 e.SERVICE_LEDGER_SCHEDULER_ENABLED='false';
 const original=globalThis.fetch;
 globalThis.fetch=(input,init={})=>{
  const url=new URL(input instanceof Request?input.url:String(input));
  if(url.origin!==preview||url.username||url.password)throw Error('VERIFY_OUTBOUND_TARGET_DENIED');
  return original(input,{...init,redirect:'error'});
 };
 installed=true;
}
