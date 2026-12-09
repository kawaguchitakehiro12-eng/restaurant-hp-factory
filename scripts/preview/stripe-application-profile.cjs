'use strict';

const {verifyIntegratedProfile}=require('./integrated-profile.cjs');

const branch='verify/stripe-payments-sandbox-20261202';
const disabled=[
 'STRIPE_SANDBOX_AUTOPAY_ENABLED','STRIPE_SANDBOX_DISPATCH_ENABLED','STRIPE_SANDBOX_WEBHOOK_ENABLED',
 'STRIPE_SANDBOX_RECONCILE_WORKER_ENABLED','STRIPE_SANDBOX_CUSTOMER_PAYMENT_ENABLED',
 'STRIPE_SANDBOX_INBOX_IMPORT_ENABLED','SERVICE_LEDGER_SCHEDULER_ENABLED',
];

function stripeApplicationProfile(env){
 if(!env.SAKUPAGE_STRIPE_APPLICATION_STAGE)return null;
 if(env.SAKUPAGE_STRIPE_APPLICATION_STAGE!=='card-setup'||env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==branch||
  env.NEXT_PUBLIC_SUPABASE_URL!=='https://mesexqltlpybptifwsox.supabase.co'||
  env.OPERATOR_MFA_REQUIRED!=='true'||env.SALES_LEDGER_V2_ENABLED!=='true'||
  env.STRIPE_SANDBOX_ENABLED!=='true'||env.STRIPE_SANDBOX_APPLICATION_ENABLED!=='true'||
  env.SALES_APPLICATION_PRECONSENT_ENABLED!=='true'||env.SAKUPAGE_COMMERCE_MODE!=='disabled'||
  env.DEMO_DELIVERY_MODE!=='disabled'||env.RESEND_PREVIEW_SEND_ENABLED!=='false'||
  disabled.some(key=>env[key]&&env[key]!=='false')||
  !/^(rk|sk)_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_SECRET_KEY??'')||
  !/^pk_test_[A-Za-z0-9]+$/.test(env.NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY??'')||
  !/^acct_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_ACCOUNT_ID??''))throw Error('VERIFY_STRIPE_APPLICATION_CONFIGURATION');
 return {SALES_LEDGER_V2_ENABLED:'true',NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY:env.NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY};
}

async function verifyStripeApplicationAccount(env,send=fetch){
 if(env.SAKUPAGE_INTEGRATED_STAGE==='editor-media-stripe')verifyIntegratedProfile(env);
 else if(!stripeApplicationProfile(env))throw Error('VERIFY_STRIPE_APPLICATION_CONFIGURATION');
 async function read(path){
  try{
   const response=await send('https://api.stripe.com'+path,{headers:{Authorization:'Bearer '+env.STRIPE_TEST_SECRET_KEY,
    'Stripe-Version':'2026-11-18.endive'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error();
   return await response.json();
  }catch{throw Error('VERIFY_STRIPE_APPLICATION_UNAVAILABLE');}
 }
 const account=await read('/v1/account');
 if(!account||account.object!=='account'||account.id!==env.STRIPE_TEST_ACCOUNT_ID)throw Error('VERIFY_STRIPE_APPLICATION_ACCOUNT');
 const balance=await read('/v1/balance');
 if(!balance||balance.object!=='balance'||balance.livemode!==false)throw Error('VERIFY_STRIPE_APPLICATION_MODE');
}

module.exports={stripeApplicationProfile,verifyStripeApplicationAccount};
