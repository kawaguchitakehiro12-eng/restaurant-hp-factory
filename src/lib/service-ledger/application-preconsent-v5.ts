import 'server-only';
import {isIP} from 'node:net';
import {parseApplicationProfile} from './application-profile';
import {CONTRACT_CONSENT_KEYS,type ContractConsents} from './contract-consents';
import type {SetupContextV4} from './setup-coordinator-v4';
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string}|null}>};
export type PreconsentInputV5={requestId:string;offerId:string;draftRevision:number;signatureName:string;corporateAuthority:boolean|null;consents:ContractConsents;reuseExistingCard:boolean};
const uuid=(v:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
/** Persists explicit consent before any provider operation. Context/IP are supplied by trusted server authentication. */
export async function reserveConsentedSetupV5(db:Db,actor:{id:string;email:string},applicationHash:string,input:PreconsentInputV5,observed:{ip:string;userAgent:string},allowedSite?:(siteId:string)=>boolean){
 if(!uuid(actor.id)||!/^[a-f0-9]{64}$/.test(applicationHash)||!uuid(input.requestId)||!uuid(input.offerId)||!Number.isSafeInteger(input.draftRevision)||typeof input.reuseExistingCard!=='boolean'||typeof input.signatureName!=='string'||!input.signatureName.trim()||input.signatureName.length>200||/[\u0000\r\n]/.test(input.signatureName)||!input.consents||CONTRACT_CONSENT_KEYS.some(k=>input.consents[k]!==true)||Object.keys(input.consents).some(k=>!CONTRACT_CONSENT_KEYS.includes(k as typeof CONTRACT_CONSENT_KEYS[number]))||!isIP(observed.ip)||!observed.userAgent.trim()||observed.userAgent.length>2048||/[\u0000\r\n]/.test(observed.userAgent))throw Error('APPLICATION_PRECONSENT_INVALID');
 const read=await db.rpc('sales_application_context_v5',{p_actor:actor.id,p_hash:applicationHash,p_request:null});if(read.error)throw Error(read.error.code==='42501'?'APPLICATION_ACCESS_DENIED':'APPLICATION_CONTEXT_UNAVAILABLE');
 const c=read.data as {applicationId:string;siteId:string;customerAccountId:string;draftRevision:number;draft:unknown;email:string;offer:{id:string;testOnly:true}|null;setup:{id:string}|null;consent:{id:string;document:Record<string,unknown>}|null};
 if(!c||!uuid(c.applicationId)||!/^[A-Za-z0-9_-]{1,100}$/.test(c.siteId)||!/^[A-Za-z0-9_-]{1,120}$/.test(c.customerAccountId)||c.email.toLowerCase()!==actor.email.toLowerCase()||c.draftRevision!==input.draftRevision||!c.offer||c.offer.id!==input.offerId||c.offer.testOnly!==true)throw Error('APPLICATION_OFFER_OR_DRAFT_CHANGED');
 if(allowedSite&&!allowedSite(c.siteId))throw Error('APPLICATION_ACCESS_DENIED');
 const profile=parseApplicationProfile(c.draft,actor.email,true),signature={name:input.signatureName.trim(),corporateAuthority:profile.kind==='corporation'?true:null};
 if(profile.kind==='corporation'?input.corporateAuthority!==true:input.corporateAuthority!==null)throw Error('APPLICATION_CORPORATE_AUTHORITY_INVALID');
 const sessionId=c.setup?.id??input.requestId;if(!uuid(sessionId))throw Error('APPLICATION_SETUP_CONTEXT_INVALID');
 const context:SetupContextV4={actorId:actor.id,applicationId:c.applicationId,sessionId,hpId:c.siteId,customerAccountId:c.customerAccountId};
 if(c.consent?.id===input.requestId){const d=c.consent.document,s=d.signature as typeof signature,p=d.profile as Record<string,unknown>,consents=d.consents as Record<string,unknown>;
  if(d.actorId!==actor.id||d.applicationId!==c.applicationId||d.setupSessionId!==sessionId||d.offerId!==input.offerId||d.draftRevision!==input.draftRevision||d.reuseExistingCard!==input.reuseExistingCard||s?.name!==signature.name||s?.corporateAuthority!==signature.corporateAuthority||Object.entries(profile).some(([k,v])=>p?.[k]!==v)||CONTRACT_CONSENT_KEYS.some(k=>consents?.[k]!==true))throw Error('APPLICATION_PRECONSENT_REQUEST_COLLISION');
  return{outcome:'saved' as const,consentId:input.requestId,replayed:true,context};
 }
 let result:Awaited<ReturnType<Db['rpc']>>;try{result=await db.rpc('sales_setup_reserve_v5',{p_actor:actor.id,p_application:c.applicationId,p_setup:sessionId,p_offer:input.offerId,p_revision:c.draftRevision,p_declaration:{signature,consents:Object.fromEntries(CONTRACT_CONSENT_KEYS.map(k=>[k,true])),context:observed,reuseExistingCard:input.reuseExistingCard},p_request:input.requestId});}catch{return{outcome:'unknown' as const};}
 if(result.error){if(['PT409','22023','42501'].includes(result.error.code??''))throw Error(result.error.code==='PT409'?'APPLICATION_CONFLICT_RELOAD':'APPLICATION_PRECONSENT_REJECTED');return{outcome:'unknown' as const};}
 const receipt=result.data as {saved?:boolean;consentId?:string;replayed?:boolean;session?:{id:string;actor_id:string;application_id:string;site_id:string;customer_id:string}}|null,s=receipt?.session;
 if(receipt?.saved!==true||receipt.consentId!==input.requestId||typeof receipt.replayed!=='boolean'||!s||s.id!==sessionId||s.actor_id!==actor.id||s.application_id!==c.applicationId||s.site_id!==c.siteId||s.customer_id!==c.customerAccountId)return{outcome:'unknown' as const};
 return{outcome:'saved' as const,consentId:input.requestId,replayed:receipt.replayed,context};
}
