import 'server-only';
import {createHash} from 'node:crypto';
import {isIP} from 'node:net';
import {parseApplicationProfile} from './application-profile';
import {validatePrice} from './policy';
import {CONTRACT_CONSENT_KEYS,type ContractConsents} from './contract-consents';
import type {PriceSnapshot} from './model';
type ApprovedLegal={version:string;text:string;sha256:string;approved:boolean};
export type WebAgreementInput={contractId:string;hpId:string;customerAccountId:string;profile:unknown;signatureName:string;corporateAuthority:boolean|null;price:PriceSnapshot;consents:ContractConsents;terms:ApprovedLegal;privacy:ApprovedLegal;acceptedAt:string;ip:string;userAgent:string;emailProof:{authUserId:string;email:string;confirmedAt:string};cardProof:{provider:'stripe_test';livemode:false;setupId:string;methodId:string;customerId:string;hpId:string;verifiedAt:string}};
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
function legal(value:ApprovedLegal){if(!value||value.approved!==true||typeof value.version!=='string'||!value.version.trim()||value.version.length>100||typeof value.text!=='string'||!value.text.trim()||Buffer.byteLength(value.text)>250000||hash(value.text)!==value.sha256)throw Error('WEB_AGREEMENT_LEGAL_NOT_APPROVED');return{version:value.version,text:value.text,sha256:value.sha256};}
function instant(value:unknown){if(typeof value!=='string'||!/^20\d\d-\d\d-\d\dT/.test(value)||!Number.isFinite(Date.parse(value)))throw Error('WEB_AGREEMENT_TIME_INVALID');return value;}
const uuid=(v:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
/** Trusted server-verified inputs only. No contract activation/provider call; never route raw browser proofs here. */
export function prepareWebAgreementV2(input:WebAgreementInput){
 if(!uuid(input.contractId)||!input.customerAccountId||!/^[A-Za-z0-9_-]{1,100}$/.test(input.hpId)||!input.emailProof||!uuid(input.emailProof.authUserId)||!/^\S+@[^\s@]+\.[^\s@]+$/.test(input.emailProof.email))throw Error('WEB_AGREEMENT_IDENTITY_INVALID');
 const profile=parseApplicationProfile(input.profile,input.emailProof.email,true),signatureName=input.signatureName?.trim();
 if(!signatureName||signatureName.length>200||/[\u0000\r\n]/.test(signatureName)||(profile.kind==='corporation'&&input.corporateAuthority!==true))throw Error('WEB_AGREEMENT_SIGNATURE_REQUIRED');
 const price=input.price;validatePrice(price);
 if(!input.consents||CONTRACT_CONSENT_KEYS.some(k=>input.consents[k]!==true)||Object.keys(input.consents).some(k=>!CONTRACT_CONSENT_KEYS.includes(k as typeof CONTRACT_CONSENT_KEYS[number])))throw Error('WEB_AGREEMENT_CONSENT_INCOMPLETE');
 const terms=legal(input.terms),privacy=legal(input.privacy),acceptedAt=instant(input.acceptedAt),emailAt=instant(input.emailProof.confirmedAt),proof=input.cardProof;
 if(!proof||proof.provider!=='stripe_test'||proof.livemode!==false||proof.hpId!==input.hpId||!/^seti_[A-Za-z0-9]+$/.test(proof.setupId)||!/^pm_[A-Za-z0-9]+$/.test(proof.methodId)||!/^cus_[A-Za-z0-9]+$/.test(proof.customerId))throw Error('WEB_AGREEMENT_CARD_NOT_VERIFIED');
 const cardAt=instant(proof.verifiedAt);if(Date.parse(emailAt)>Date.parse(acceptedAt)||Date.parse(cardAt)>Date.parse(acceptedAt))throw Error('WEB_AGREEMENT_PROOF_TIME_INVALID');
 if(!isIP(input.ip)||typeof input.userAgent!=='string'||!input.userAgent.trim()||input.userAgent.length>2048||/[\u0000\r\n]/.test(input.userAgent))throw Error('WEB_AGREEMENT_CONTEXT_REQUIRED');
 const snapshot={netYen:price.netYen,taxBps:price.taxBps,taxYen:price.taxYen,grossYen:price.grossYen,version:price.version};
 const document={version:2,mode:'stripe_test',contractId:input.contractId,hpId:input.hpId,customerAccountId:input.customerAccountId,contractor:profile,signature:{name:signatureName,corporateAuthority:profile.kind==='corporation'?true:null},price:snapshot,acceptedAt,context:{ip:input.ip,userAgent:input.userAgent},terms,privacy,consents:Object.fromEntries(CONTRACT_CONSENT_KEYS.map(k=>[k,true])),verification:{email:{authUserId:input.emailProof.authUserId,email:profile.email,confirmedAt:emailAt},card:{provider:'stripe_test',livemode:false,setupId:proof.setupId,methodId:proof.methodId,customerId:proof.customerId,hpId:proof.hpId,verifiedAt:cardAt}}};
 const canonical=JSON.stringify(document,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
 if(Buffer.byteLength(canonical)>600000)throw Error('WEB_AGREEMENT_SIZE_LIMIT');
 const freeze=(v:object)=>{for(const child of Object.values(v))if(child&&typeof child==='object')freeze(child);Object.freeze(v);};freeze(document);
 return Object.freeze({document,canonical,sha256:hash(canonical)});
}
