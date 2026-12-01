import 'server-only';
import {createHash} from 'node:crypto';
import {validatePrice} from './policy';
import type {PriceSnapshot} from './model';
export const REQUIRED_CONSENTS=['monthly_price','no_initial_fee','no_proration','minimum_six_months','no_early_cancellation','minimum_total','automatic_renewal','automatic_card_payment','next_month_twentieth','arrears_policy','terms','privacy'] as const;
export type AgreementInput={contractId:string;hpId:string;contractorSnapshotId:string;contractorSnapshot:Record<string,string>;price:PriceSnapshot;acceptedAt:string;observedIp:string;observedUserAgent:string;terms:{version:string;text:string};privacy:{version:string;text:string};consents:Record<typeof REQUIRED_CONSENTS[number],boolean>;emailVerificationRef:string;cardVerificationRef:string};
/** Server-verified references only. This prepares an evidence document, not a contract or charge. */
export function prepareAgreementEvidence(input:AgreementInput){
 validatePrice(input.price);
 const keys=['kind','legalName','tradeName','representative','applicant','address','phone','email','invoiceName','corporateNumber','storeName','storeAddress','storePhone','domain1','domain2','domain3'];
 if(!input.contractorSnapshot||Object.keys(input.contractorSnapshot).some(k=>!keys.includes(k))||!['corporation','sole'].includes(input.contractorSnapshot.kind))throw Error('CONTRACTOR_SNAPSHOT_INVALID');
 const contractorSnapshot=Object.fromEntries(keys.map(k=>{const v=input.contractorSnapshot[k]??'';if(typeof v!=='string'||v.length>4000)throw Error('CONTRACTOR_SNAPSHOT_INVALID');return [k,v];}));
 for(const k of ['representative','applicant','address','phone','email','invoiceName','storeName','storeAddress','storePhone',...(contractorSnapshot.kind==='corporation'?['legalName']:[])])if(!contractorSnapshot[k].trim())throw Error('CONTRACTOR_SNAPSHOT_INCOMPLETE');
 for(const value of [input.contractId,input.hpId,input.contractorSnapshotId,input.emailVerificationRef,input.cardVerificationRef,input.terms.version,input.terms.text,input.privacy.version,input.privacy.text])if(typeof value!=='string'||!value.trim())throw Error('CONTRACT_EVIDENCE_INCOMPLETE');
 if(!Number.isFinite(Date.parse(input.acceptedAt))||!input.observedIp||!input.observedUserAgent||REQUIRED_CONSENTS.some(k=>input.consents[k]!==true)||Object.keys(input.consents).some(k=>!REQUIRED_CONSENTS.includes(k as typeof REQUIRED_CONSENTS[number])))throw Error('CONTRACT_CONSENT_INCOMPLETE');
 // Explicit projection excludes unexpected fields, particularly provider secrets/card data.
 const price={netYen:input.price.netYen,taxBps:input.price.taxBps,taxYen:input.price.taxYen,grossYen:input.price.grossYen,version:input.price.version};
 const document={version:1,contractId:input.contractId,hpId:input.hpId,contractorSnapshotId:input.contractorSnapshotId,contractorSnapshot,price,acceptedAt:input.acceptedAt,observedIp:input.observedIp,observedUserAgent:input.observedUserAgent,terms:{version:input.terms.version,text:input.terms.text},privacy:{version:input.privacy.version,text:input.privacy.text},consents:Object.fromEntries(REQUIRED_CONSENTS.map(k=>[k,true])),emailVerificationRef:input.emailVerificationRef,cardVerificationRef:input.cardVerificationRef};
 const canonical=JSON.stringify(document,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
 const freeze=(value:object)=>{for(const child of Object.values(value))if(child&&typeof child==='object')freeze(child);Object.freeze(value);};freeze(document);
 // Hash is integrity metadata, not a digital signature or immutable DB storage guarantee.
 return Object.freeze({document,sha256:createHash('sha256').update(canonical).digest('hex')});
}
