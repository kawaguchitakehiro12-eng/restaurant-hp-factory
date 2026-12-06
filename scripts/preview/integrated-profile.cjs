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
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==branch||
  Object.entries(required).some(([key,value])=>env[key]!==value)||
  disabled.some(key=>env[key]&&env[key]!=='false')||
  env.STRIPE_TEST_SECRET_KEY||env.RESEND_API_KEY||env.MEDIA_CONTROL_SECRET){
  throw Error('VERIFY_INTEGRATED_PREVIEW_CONFIGURATION');
 }
 return {...required};
}
module.exports={branch,customerSite,verifyIntegratedProfile};
