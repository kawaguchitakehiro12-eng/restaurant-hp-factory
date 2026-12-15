/** Deliberately Preview-only until a separate production release is approved. */
export function ledgerPreviewEnabled(env:NodeJS.ProcessEnv=process.env){
 return env.SALES_LEDGER_V2_ENABLED==='true'&&env.VERCEL_ENV==='preview'&&env.NEXT_PUBLIC_SUPABASE_URL==='https://mesexqltlpybptifwsox.supabase.co';
}
export function applicationPreconsentEnabled(env:NodeJS.ProcessEnv=process.env){
 return ledgerPreviewEnabled(env)&&env.SALES_APPLICATION_PRECONSENT_ENABLED==='true';
}
export function domainResubmissionEnabled(site:string,env:NodeJS.ProcessEnv=process.env){
 return ledgerPreviewEnabled(env)&&env.SALES_DOMAIN_RESUBMISSION_ENABLED==='true'&&/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(site);
}
export const stage3RecontractFixtureId='synthetic-stage3-recontract-qa-20261210';
export const stage6ScenarioSite='synthetic-stripe-stage6-qa-20261215';
export function isStage6ScenarioSite(site:unknown,env:NodeJS.ProcessEnv=process.env){
 return site===stage6ScenarioSite&&ledgerPreviewEnabled(env)&&
  env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
  env.VERCEL_PROJECT_ID==='prj_KPJVwrOmk46IkaSnx3BbqK0cWOFl'&&
  env.SAKUPAGE_INTEGRATED_STAGE==='editor-media-stripe'&&
  env.STRIPE_SANDBOX_INTEGRATED_ENABLED==='true'&&env.SALES_STAGE6_SCENARIO_ENABLED==='true';
}
function isIntegratedContractPublicationFixture(site:string,env:NodeJS.ProcessEnv){
 return env.VERCEL_GIT_COMMIT_REF==="verify/integrated-service-20261206"&&
  env.SAKUPAGE_INTEGRATED_STAGE==="editor-media-stripe"&&env.STRIPE_SANDBOX_INTEGRATED_ENABLED==="true"&&
  (site==="synthetic-stripe-notice-qa-20261207"||site===stage3RecontractFixtureId||isStage6ScenarioSite(site,env));
}
export function customerPublicationPreviewEnabled(site:string,env:NodeJS.ProcessEnv=process.env){
 if(env.VERCEL_GIT_COMMIT_REF==="verify/integrated-service-20261206"&&site!=="synthetic-hp-customer-qa-20261206"&&
  !isIntegratedContractPublicationFixture(site,env))return false;
 return ledgerPreviewEnabled(env)&&env.SALES_PUBLIC_CONTRACT_GATE_ENABLED==='true'&&
  env.SALES_CUSTOMER_PUBLICATION_ENABLED==='true'&&/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(site);
}
export function publishedVersionPreviewEnabled(site:string,env:NodeJS.ProcessEnv=process.env){
 const enabled=customerPublicationPreviewEnabled(site,env)&&env.SALES_PUBLISHED_VERSIONS_ENABLED==="true"&&
  (env.SALES_PUBLISHED_VERSIONS_SITE_ID===site||isIntegratedContractPublicationFixture(site,env));
 if(enabled&&env.MEDIA_STORAGE_MODE&&env.MEDIA_STORAGE_MODE!=="disabled")throw Error("PUBLISHED_VERSION_MEDIA_CONFIGURATION");
 return enabled;
}
export function arrearsOperationsPreviewEnabled(site?:string,env:NodeJS.ProcessEnv=process.env){
 return ledgerPreviewEnabled(env)&&env.SALES_ARREARS_OPERATIONS_ENABLED==='true'&&
  (site===undefined||/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(site));
}
export function collectionPreviewEnabled(site:string,env:NodeJS.ProcessEnv=process.env){
 return arrearsOperationsPreviewEnabled(undefined,env)||(
  ledgerPreviewEnabled(env)&&env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
  env.STRIPE_SANDBOX_STAGE4_ENABLED==='true'&&(site==='synthetic-stripe-notice-qa-20261207'||isStage6ScenarioSite(site,env)));
}
export function operatorDirectoryPreviewEnabled(env:NodeJS.ProcessEnv=process.env){
 return ledgerPreviewEnabled(env)&&env.SALES_ADMIN_DIRECTORY_ENABLED==='true';
}
export function emergencyEditPreviewEnabled(site:string,env:NodeJS.ProcessEnv=process.env){
 return arrearsOperationsPreviewEnabled(site,env)&&env.SALES_EMERGENCY_EDIT_HOLD_ENABLED==='true';
}
export function guestSupportPreviewEnabled(env:NodeJS.ProcessEnv=process.env){
 return ledgerPreviewEnabled(env)&&env.SALES_GUEST_SUPPORT_ENABLED==='true'&&
  ['verify/service-operations-20261202','verify/integrated-service-20261206'].includes(env.VERCEL_GIT_COMMIT_REF??'');
}
export function providerIdentityPreviewEnabled(env:NodeJS.ProcessEnv=process.env){
 return ledgerPreviewEnabled(env)&&env.SALES_PROVIDER_IDENTITY_ENABLED==='true'&&env.VERCEL_GIT_COMMIT_REF==='verify/service-operations-20261202';
}
export function schedulerRecoveryEnabled(env:NodeJS.ProcessEnv=process.env){
 return ledgerPreviewEnabled(env)&&env.SALES_LEDGER_SCHEDULER_RECOVERY_ENABLED==='true';
}
export function isolatedHpEditorEnabled(siteId:string){
 return siteId==="synthetic-muse-qa-20261206" && process.env.VERCEL_ENV==="preview" &&
  ["verify/mail-delivery-20261204","verify/integrated-service-20261206"].some(branch=>process.env.VERCEL_GIT_COMMIT_REF===branch) &&
  process.env.NEXT_PUBLIC_SUPABASE_URL==="https://mesexqltlpybptifwsox.supabase.co";
}
export function hpContentV3Enabled(siteId?:string){
 if(siteId&&isolatedHpEditorEnabled(siteId))return true;
 const requested=process.env.HP_PRODUCT_WRITES_ENABLED==='true'||process.env.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED==='true';
 if(!requested)return false;
 if(!ledgerPreviewEnabled()||process.env.HP_PRODUCT_WRITES_ENABLED!=='true'||process.env.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED!=='true'||process.env.OPERATOR_DELTA_WRITES_ENABLED!=='true')throw Error('HP_CONTENT_CONFIGURATION_INCONSISTENT');
 return true;
}
