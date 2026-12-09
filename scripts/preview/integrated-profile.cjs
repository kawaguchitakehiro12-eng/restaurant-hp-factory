'use strict';

const branch='verify/integrated-service-20261206';
const customerSite='synthetic-hp-customer-qa-20261206';
const required={
 SALES_LEDGER_V2_ENABLED:'true',
 SALES_PUBLIC_CONTRACT_GATE_ENABLED:'true',
 SALES_CUSTOMER_PUBLICATION_ENABLED:'true',
 SALES_PUBLISHED_VERSIONS_ENABLED:'true',
 SALES_PUBLISHED_VERSIONS_SITE_ID:customerSite,
 OPERATOR_ATOMIC_WRITES_ENABLED:'true',
 OPERATOR_MFA_REQUIRED:'true',
 SAKUPAGE_COMMERCE_MODE:'disabled',
 MEDIA_STORAGE_MODE:'disabled',
 DEMO_DELIVERY_MODE:'disabled',
 RESEND_PREVIEW_SEND_ENABLED:'false',
};
const disabled=[
 'STRIPE_SANDBOX_ENABLED','STRIPE_SANDBOX_DISPATCH_ENABLED','STRIPE_SANDBOX_AUTOPAY_ENABLED',
 'STRIPE_SANDBOX_APPLICATION_ENABLED','STRIPE_SANDBOX_INBOX_IMPORT_ENABLED','SERVICE_LEDGER_SCHEDULER_ENABLED',
];
function verifyIntegratedProfile(env){
 const stage=env.SAKUPAGE_INTEGRATED_STAGE;
 const stripe=stage==='editor-media-stripe';
 const initialDisabled=[...disabled,'STRIPE_SANDBOX_INTEGRATED_ENABLED','STRIPE_SANDBOX_CARD_CHANGE_ENABLED',
  'STRIPE_SANDBOX_WEBHOOK_ENABLED','STRIPE_SANDBOX_CUSTOMER_PAYMENT_ENABLED','STRIPE_SANDBOX_RECONCILE_WORKER_ENABLED'];
 const permitted=new Set(stripe?['STRIPE_SANDBOX_ENABLED','STRIPE_SANDBOX_INTEGRATED_ENABLED','STRIPE_SANDBOX_APPLICATION_ENABLED']:[]);
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==branch||
  Object.entries(required).some(([key,value])=>env[key]!==value)||
  initialDisabled.some(key=>!permitted.has(key)&&env[key]&&env[key]!=='false')||
  (!stripe&&env.STRIPE_TEST_SECRET_KEY)||env.RESEND_API_KEY||env.MEDIA_CONTROL_SECRET||
  (env.CUSTOMER_EMAIL_CHANGE_PREVIEW_SEND_ENABLED&&env.CUSTOMER_EMAIL_CHANGE_PREVIEW_SEND_ENABLED!=='false')){
  throw Error('VERIFY_INTEGRATED_PREVIEW_CONFIGURATION');
 }
 if(stripe&&([...permitted].some(key=>env[key]!=='true')||
  env.SALES_APPLICATION_PRECONSENT_ENABLED!=='true'||
  !/^(sk|rk)_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_SECRET_KEY??'')||
  !/^pk_test_[A-Za-z0-9]+$/.test(env.NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY??'')||
  !/^acct_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_ACCOUNT_ID??'')))throw Error('VERIFY_INTEGRATED_STRIPE_CONFIGURATION');
 const imageOperations=env.MEDIA_EDITOR_BACKUP_ENABLED==='true'||env.MEDIA_EDITOR_RETIREMENT_ENABLED==='true';
 if(stage===undefined){
  if(imageOperations||env.MEDIA_EDITOR_PREVIEW_ENABLED==='true'||env.MEDIA_EDITOR_PUBLIC_ENABLED==='true'||
   env.NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED==='isolated-preview')throw Error('VERIFY_INTEGRATED_EDITOR_MEDIA_CONFIGURATION');
  return {...required};
 }
 if((stage!=='editor-media'&&!stripe)||env.MEDIA_EDITOR_PREVIEW_ENABLED!=='true'||env.MEDIA_EDITOR_PUBLIC_ENABLED!=='true'||
  (imageOperations&&(stripe||env.SALES_ADMIN_DIRECTORY_ENABLED!=='true'))||
  env.NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED!=='isolated-preview'||
  !/^https:\/\/sakupage-media-editor-qa[.][a-z0-9-]+[.]workers[.]dev$/.test(env.NEXT_PUBLIC_MEDIA_ORIGIN??'')||
  (env.MEDIA_EDITOR_CONTROL_SECRET??'').length<32)throw Error('VERIFY_INTEGRATED_EDITOR_MEDIA_CONFIGURATION');
 return {...required,NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED:env.NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED,
  NEXT_PUBLIC_MEDIA_ORIGIN:env.NEXT_PUBLIC_MEDIA_ORIGIN,
  ...(stripe?{NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY:env.NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY}:{})};

}
module.exports={branch,customerSite,verifyIntegratedProfile};
