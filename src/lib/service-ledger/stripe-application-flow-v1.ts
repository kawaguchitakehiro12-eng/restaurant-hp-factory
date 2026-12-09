import 'server-only';
import {completeTestApplicationV5} from './application-completion-v4';
import {SetupCoordinatorV4} from './setup-coordinator-v4';
import {createSetupRepositoryV4} from './setup-repository-v4';
import {supportUuid} from './support-v1';
import {isStripeApplicationFixture} from './stripe-sandbox-config';
import {CONTRACT_CONSENT_KEYS,type ContractConsents} from './contract-consents';

type Db=Parameters<typeof completeTestApplicationV5>[0];
type Actor=Parameters<typeof completeTestApplicationV5>[2];
type Stripe=ConstructorParameters<typeof SetupCoordinatorV4>[2];
type Command={action:'start';consentId:string}|{action:'complete';consentId:string;requestId:string};
type Consent={id:string;acceptedAt:string;document:{
 actorId:string;applicationId:string;setupSessionId:string;offerId:string;draftRevision:number;
 termsHash:string;privacyHash:string;signature:{name:string;corporateAuthority:true|null};consents:ContractConsents;
 context:{ip:string;userAgent:string};
}};
type Context={email:string;applicationId:string;siteId:string;customerAccountId:string;draftRevision:number;
 setup:{id:string}|null;offer:{id:string;testOnly:boolean;terms:{sha256:string};privacy:{sha256:string}}|null;
 consent:Consent|null;completed?:{saved:boolean;testOnly:boolean;contractEstablished:boolean;requestId:string;contractId:string}};

/** Authenticated V5 consent -> Stripe SetupIntent -> verified evidence -> atomic test contract. */
export async function runStripeApplicationFlowV1(db:Db,stripe:Stripe,actor:Actor,applicationHash:string,command:Command){
 const read=await db.rpc('sales_application_context_v5',{p_actor:actor.id,p_hash:applicationHash,
  p_request:command.action==='complete'?command.requestId:null});
 if(read.error)throw Error(read.error.code==='42501'?'APPLICATION_ACCESS_DENIED':'APPLICATION_CONTEXT_UNAVAILABLE');
 const current=read.data as Context|null;
 if(current?.completed){
  const r=current.completed;
  if(command.action!=='complete'||r.saved!==true||r.testOnly!==true||r.contractEstablished!==true
   ||r.requestId!==command.requestId||r.contractId!==command.requestId)throw Error('APPLICATION_RECEIPT_UNKNOWN');
  return{state:'contract_completed' as const,contractId:r.contractId,testOnly:true as const};
 }
 const consent=current?.consent,d=consent?.document,offer=current?.offer,sessionId=current?.setup?.id;
 if(!current||!isStripeApplicationFixture(current.siteId)||current.email?.toLowerCase()!==actor.email.toLowerCase()||!supportUuid(sessionId)||!d||
  consent.id!==command.consentId||d.actorId!==actor.id||d.applicationId!==current.applicationId||d.setupSessionId!==sessionId||
  offer?.testOnly!==true||d.offerId!==offer.id||d.draftRevision!==current.draftRevision||
  d.termsHash!==offer.terms?.sha256||d.privacyHash!==offer.privacy?.sha256||
  typeof d.signature?.name!=='string'||(d.signature.corporateAuthority!==null&&d.signature.corporateAuthority!==true)||
  CONTRACT_CONSENT_KEYS.some(key=>d.consents?.[key]!==true)||!d.context){
  throw Error('APPLICATION_PRECONSENT_REQUIRED');
 }
 const context={actorId:actor.id,applicationId:current.applicationId,sessionId,hpId:current.siteId,customerAccountId:current.customerAccountId};
 const setup=new SetupCoordinatorV4(context,createSetupRepositoryV4(db,context),stripe);
 if(command.action==='start')return setup.start();
 await setup.verify();
 const result=await completeTestApplicationV5(db,stripe,actor,applicationHash,{
  consentId:consent.id,offerId:offer.id,draftRevision:current.draftRevision,signatureName:d.signature.name,
  corporateAuthority:d.signature.corporateAuthority,consents:d.consents,requestId:command.requestId,
 },d.context);
 if(result.outcome!=='saved'||result.data.contractId!==command.requestId)return{state:'unknown' as const};
 return{state:'contract_completed' as const,contractId:command.requestId,testOnly:true as const};
}
