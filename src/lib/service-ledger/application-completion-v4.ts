import 'server-only';
import {prepareWebAgreementV2,type WebAgreementInput} from './web-agreement-v2';
import type {StripeTestPayments} from './stripe-test';
import type {PriceSnapshot} from './model';
import {CONTRACT_CONSENT_KEYS,type ContractConsents} from './contract-consents';
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string}|null}>};
type Legal={version:string;text:string;sha256:string};
type Context={applicationId:string;siteId:string;customerAccountId:string;draft:unknown;draftRevision:number;email:string;consent?:{id:string;acceptedAt:string;document:{offerId:string;draftRevision:number;signature:{name:string;corporateAuthority:boolean|null};termsHash:string;privacyHash:string;consents:ContractConsents;context:{ip:string;userAgent:string};reuseExistingCard:boolean}}|null;offer:{id:string;testOnly:true;price:PriceSnapshot;terms:Legal;privacy:Legal}|null;setup:{id:string;site_id:string;customer_id:string;actor_id:string;application_id:string;state:string;customer_ref:string;setup_ref:string;method_ref:string;verified_at:string;card:{brand:string;last4:string;expiryMonth:number;expiryYear:number}}|null};
type Confirmation={offerId:string;draftRevision:number;signatureName:string;corporateAuthority:boolean|null;consents:ContractConsents;requestId:string;consentId?:string};
const uuid=(v:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
/** Server only. No environment/key reads. The caller must enforce exact Preview/test configuration. */
export async function completeTestApplicationV4(db:Db,stripe:Pick<StripeTestPayments,'verifyCardSetup'|'cardDetails'>,actor:{id:string;email:string;emailConfirmedAt:string},applicationHash:string,confirmation:Confirmation,observed:{ip:string;userAgent:string},now=new Date(),pipeline:4|5=4){
 if(!uuid(actor.id)||!/^[a-f0-9]{64}$/.test(applicationHash)||!uuid(confirmation.requestId)||!uuid(confirmation.offerId)||!Number.isSafeInteger(confirmation.draftRevision))throw Error('APPLICATION_CONFIRMATION_INVALID');
 const read=await db.rpc(pipeline===5?'sales_application_context_v5':'sales_application_context_v4',{p_actor:actor.id,p_hash:applicationHash,p_request:confirmation.requestId});
 if(read.error)throw Error(read.error.code==='42501'?'APPLICATION_ACCESS_DENIED':'APPLICATION_CONTEXT_UNAVAILABLE');
 const value=read.data as Context&{completed?:Record<string,unknown>};
 if(value?.completed){if(value.completed.saved!==true||value.completed.requestId!==confirmation.requestId||value.completed.testOnly!==true||value.completed.contractEstablished!==true)throw Error('APPLICATION_RECEIPT_UNKNOWN');return{outcome:'saved' as const,data:value.completed};}
 const c=value,s=c?.setup,o=c?.offer;
 if(!c||c.email.toLowerCase()!==actor.email.toLowerCase()||!uuid(c.applicationId)||!c.siteId||!c.customerAccountId||c.draftRevision!==confirmation.draftRevision||!o||o.id!==confirmation.offerId||o.testOnly!==true)throw Error('APPLICATION_OFFER_OR_DRAFT_CHANGED');
 if(!s||s.state!=='verified'||s.actor_id!==actor.id||s.application_id!==c.applicationId||s.site_id!==c.siteId||s.customer_id!==c.customerAccountId)throw Error('APPLICATION_CARD_NOT_VERIFIED');
 let evidenceContext=observed;
 if(pipeline===5){
  const prior=c.consent,d=prior?.document;
  if(!prior||!uuid(prior.id)||(confirmation.consentId!==undefined&&prior.id!==confirmation.consentId)||!d||d.offerId!==o.id||d.draftRevision!==c.draftRevision
   ||d.signature?.name!==confirmation.signatureName.trim()||d.signature.corporateAuthority!==confirmation.corporateAuthority
   ||d.termsHash!==o.terms.sha256||d.privacyHash!==o.privacy.sha256
   ||CONTRACT_CONSENT_KEYS.some(key=>d.consents?.[key]!==true||confirmation.consents?.[key]!==true)
   ||!d.context||!Number.isFinite(Date.parse(prior.acceptedAt))||Date.parse(prior.acceptedAt)>now.getTime()
   ||(Date.parse(s.verified_at)<Date.parse(prior.acceptedAt)&&d.reuseExistingCard!==true))throw Error('APPLICATION_PRECONSENT_REQUIRED');
  evidenceContext=d.context;
 }
 // Re-read the actual provider: a browser's success flag never creates a contract.
 const proof=await stripe.verifyCardSetup(s.setup_ref,s.customer_ref,c.siteId),card=await stripe.cardDetails(proof.methodId,s.customer_ref);
 if(proof.methodId!==s.method_ref||card.methodId!==s.method_ref||card.customerId!==s.customer_ref||['brand','last4','expiryMonth','expiryYear'].some(key=>card[key as keyof typeof card]!==s.card[key as keyof typeof s.card]))throw Error('APPLICATION_CARD_PROOF_CHANGED');
 const input:WebAgreementInput={contractId:confirmation.requestId,hpId:c.siteId,customerAccountId:c.customerAccountId,profile:c.draft,signatureName:confirmation.signatureName,corporateAuthority:confirmation.corporateAuthority,price:o.price,consents:confirmation.consents,terms:{...o.terms,approved:true},privacy:{...o.privacy,approved:true},acceptedAt:now.toISOString(),ip:evidenceContext.ip,userAgent:evidenceContext.userAgent,emailProof:{authUserId:actor.id,email:actor.email,confirmedAt:actor.emailConfirmedAt},cardProof:{provider:'stripe_test',livemode:false,setupId:s.setup_ref,methodId:s.method_ref,customerId:s.customer_ref,hpId:c.siteId,verifiedAt:s.verified_at}};
 const evidence=prepareWebAgreementV2(input);
 let result:Awaited<ReturnType<Db['rpc']>>;
 try{result=await db.rpc(pipeline===5?'sales_application_complete_v5':'sales_application_complete_v4',{p_actor:actor.id,p_application:c.applicationId,p_setup:s.id,p_offer:o.id,p_draft_revision:c.draftRevision,p_contract:confirmation.requestId,p_document:evidence.document,p_canonical:evidence.canonical,p_hash:evidence.sha256,p_request:confirmation.requestId,...(pipeline===5?{p_consent:c.consent!.id}:{})});}catch{return{outcome:'unknown' as const};}
 if(result.error){if(['42501','22023','PT409'].includes(result.error.code??''))throw Error(result.error.code==='PT409'?'APPLICATION_CONFLICT_RELOAD':'APPLICATION_CONFIRMATION_REJECTED');return{outcome:'unknown' as const};}
 const receipt=result.data as Record<string,unknown>|null;
 if(receipt?.saved!==true||receipt.requestId!==confirmation.requestId||receipt.contractId!==confirmation.requestId||receipt.applicationId!==c.applicationId||receipt.siteId!==c.siteId||receipt.testOnly!==true||receipt.contractEstablished!==true)return{outcome:'unknown' as const};
 return{outcome:'saved' as const,data:receipt};
}
/** Native card-enabled callers must use V5. V4 is retained solely for historical compatibility. */
export function completeTestApplicationV5(db:Db,stripe:Pick<StripeTestPayments,'verifyCardSetup'|'cardDetails'>,actor:{id:string;email:string;emailConfirmedAt:string},applicationHash:string,confirmation:Confirmation,observed:{ip:string;userAgent:string},now=new Date()){
 return completeTestApplicationV4(db,stripe,actor,applicationHash,confirmation,observed,now,5);
}
