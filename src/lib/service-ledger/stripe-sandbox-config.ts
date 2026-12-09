import 'server-only';
import {applicationPreconsentEnabled,ledgerPreviewEnabled} from './config';

export const STRIPE_SANDBOX_PREVIEW_BRANCH='verify/stripe-payments-sandbox-20261202';
export const isStripeTestServerKey=(key:string)=>/^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(key);
export const isStripeSandboxFixture=(siteId:unknown)=>typeof siteId==='string'&&/^synthetic-stripe-[a-z0-9-]{1,80}$/.test(siteId);

export function isStripeApplicationFixture(siteId:unknown,env:NodeJS.ProcessEnv=process.env){
 return env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'
  ?siteId==='synthetic-stripe-notice-qa-20261207'
  :isStripeSandboxFixture(siteId);
}

// Receipt import does not need the payment, dispatch, or reconciliation switches.
export function readStripeInboxImportConfig(env:NodeJS.ProcessEnv=process.env){
 if(env.STRIPE_SANDBOX_INBOX_IMPORT_ENABLED!=='true'||
  env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==STRIPE_SANDBOX_PREVIEW_BRANCH||
  env.NEXT_PUBLIC_SUPABASE_URL!=='https://mesexqltlpybptifwsox.supabase.co')return null;
 const accountId=env.STRIPE_TEST_ACCOUNT_ID,secret=env.STRIPE_INBOX_READ_SECRET;
 if(!accountId||!/^acct_[A-Za-z0-9]{1,95}$/.test(accountId)||!secret||secret.length<32)return null;
 return {accountId,secret,origin:'https://sakupage-stripe-inbox-qa.sakupage-admin.workers.dev'};
}

/** Keep the sandbox integration off unless the dedicated Preview is explicitly enabled. */
export function readStripeSandboxConfig(env:NodeJS.ProcessEnv=process.env){
 if(env.STRIPE_SANDBOX_ENABLED!=='true')return null;
 if(!ledgerPreviewEnabled(env)||env.VERCEL_GIT_COMMIT_REF!==STRIPE_SANDBOX_PREVIEW_BRANCH){
  throw Error('STRIPE_SANDBOX_TARGET_DENIED');
 }
 return readStripeTestCredentials(env);
}

function readStripeTestCredentials(env:NodeJS.ProcessEnv){
 const {STRIPE_TEST_SECRET_KEY:key,STRIPE_TEST_ACCOUNT_ID:accountId,NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY:publishableKey}=env;
 if(!key||!isStripeTestServerKey(key)||!accountId||!/^acct_[A-Za-z0-9]+$/.test(accountId)
  ||!publishableKey||!/^pk_test_[A-Za-z0-9]+$/.test(publishableKey))throw Error('STRIPE_SANDBOX_CONFIGURATION');
 return{key,accountId,publishableKey};
}

export function readStripeSandboxWebhookSecret(env:NodeJS.ProcessEnv=process.env){
 if(env.STRIPE_SANDBOX_WEBHOOK_ENABLED!=='true')return null;
 if(!readStripeSandboxConfig(env))throw Error('STRIPE_SANDBOX_DISABLED');
 const secret=env.STRIPE_TEST_WEBHOOK_SECRET;
 if(!secret||!/^whsec_[A-Za-z0-9]+$/.test(secret))throw Error('STRIPE_SANDBOX_WEBHOOK_CONFIGURATION');
 return secret;
}

export function readStripeSandboxApplicationConfig(env:NodeJS.ProcessEnv=process.env){
 if(env.STRIPE_SANDBOX_APPLICATION_ENABLED!=='true'||!applicationPreconsentEnabled(env))return null;
 if(env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'){
  if(env.SAKUPAGE_INTEGRATED_STAGE!=='editor-media-stripe'||env.STRIPE_SANDBOX_INTEGRATED_ENABLED!=='true'||
   env.STRIPE_SANDBOX_ENABLED!=='true')return null;
  return readStripeTestCredentials(env);
 }
 return readStripeSandboxConfig(env);
}

export function readStripeSandboxDispatchConfig(env:NodeJS.ProcessEnv=process.env){
 if(env.STRIPE_SANDBOX_DISPATCH_ENABLED!=='true')return null;
 return readStripeSandboxConfig(env);
}
