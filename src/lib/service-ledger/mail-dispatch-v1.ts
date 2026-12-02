import 'server-only';
import {supportUuid} from './support-v1';
export type TestMailEnvelope={from:string;to:string;subject:string;text:string;testOnly:true};
type Receipt={saved:boolean;id:string;state:'claimed'|'accepted'|'rejected'|'unknown';replayed:boolean;revision?:number};
export type TestMailRepository={claim(envelope:TestMailEnvelope):Promise<Receipt>;result(state:'accepted'|'rejected'|'unknown',providerRef:string|null,code:string):Promise<Receipt>};
export type IsolatedMailTransport={kind:'isolated-test';send(envelope:Readonly<TestMailEnvelope>,idempotencyKey:string):Promise<{state:'accepted';id:string}|{state:'rejected';code:string}|{state:'unknown'}>};
const code=(v:string)=>/^[A-Z0-9_]{1,80}$/.test(v);
export class MailAdmissionError extends Error{constructor(readonly outcome:'deferred'|'denied'|'invalid'|'conflict'){super('MAIL_ADMISSION_'+outcome.toUpperCase());}}
/** No live transport, keys, HTTP route or scheduler. Safe fake recipients only. */
export async function dispatchIsolatedMailV1(repository:TestMailRepository,transport:IsolatedMailTransport,requestId:string,input:TestMailEnvelope){
 if(transport.kind!=='isolated-test'||!supportUuid(requestId)||!input||Object.keys(input).some(k=>!['from','to','subject','text','testOnly'].includes(k))||input.testOnly!==true||![input.from,input.to].every(v=>typeof v==='string'&&/^[^\s<>@]+@[^\s<>@]+\.invalid$/.test(v))||typeof input.subject!=='string'||!input.subject.trim()||input.subject.length>200||/[\r\n]/.test(input.subject)||typeof input.text!=='string'||!input.text.trim()||input.text.length>20000)throw Error('TEST_MAIL_INPUT_INVALID');
 const envelope=Object.freeze({...input});
 let reservation:Receipt;try{reservation=await repository.claim(envelope);}catch(e){return{outcome:e instanceof MailAdmissionError?e.outcome:'unknown',requestId,dispatched:false} as const;}
 if(reservation.saved!==true||reservation.id!==requestId)return{outcome:'unknown',requestId,dispatched:false} as const;
 // A returned old reservation may have already reached the provider, even with no recorded result.
 if(reservation.replayed)return{outcome:reservation.state==='claimed'?'unknown':reservation.state,requestId,dispatched:false} as const;
 if(reservation.state!=='claimed')return{outcome:'unknown',requestId,dispatched:false} as const;
 let state:'accepted'|'rejected'|'unknown'='unknown',providerRef:string|null=null,resultCode='TRANSPORT_UNKNOWN';
 try{const r=await transport.send(envelope,'saku_mail_'+requestId);if(r.state==='accepted'&&supportUuid(r.id)){state='accepted';providerRef=r.id;resultCode='PROVIDER_ACCEPTED';}else if(r.state==='rejected'&&code(r.code)){state='rejected';resultCode=r.code;}}catch{/* May have been accepted: never retry the provider. */}
 try{const r=await repository.result(state,providerRef,resultCode);if(r.saved!==true||r.id!==requestId||r.state!==state)throw Error();return{outcome:state,requestId,dispatched:true} as const;}catch{return{outcome:'unknown',requestId,dispatched:true} as const;}
}
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string}|null}>};
export function createTestMailRepositoryV1(db:Db,context:{actorId:string;outboxId:string;requestId:string;quota:{dayLimit:number;monthLimit:number;externalDay:number;externalMonth:number;checkedAt:string}}):TestMailRepository{
 if(![context.actorId,context.outboxId,context.requestId].every(supportUuid))throw Error('MAIL_CONTEXT_INVALID');
 const read=(data:unknown):Receipt=>{const r=data as Receipt|null;if(!r||r.saved!==true||r.id!==context.requestId||!['claimed','accepted','rejected','unknown'].includes(r.state)||typeof r.replayed!=='boolean')throw Error('MAIL_RECEIPT_UNKNOWN');return r;};
 return{async claim(envelope){const q=context.quota,{data,error}=await db.rpc('sales_mail_claim_v1',{p_actor:context.actorId,p_outbox:context.outboxId,p_request:context.requestId,p_envelope:envelope,p_day_limit:q.dayLimit,p_month_limit:q.monthLimit,p_external_day:q.externalDay,p_external_month:q.externalMonth,p_checked_at:q.checkedAt});if(error){if(error.code==='PT429')throw new MailAdmissionError('deferred');if(error.code==='42501')throw new MailAdmissionError('denied');if(error.code==='22023')throw new MailAdmissionError('invalid');if(error.code==='PT409')throw new MailAdmissionError('conflict');throw Error('MAIL_CLAIM_UNKNOWN');}return read(data);},async result(state,ref,code){const {data,error}=await db.rpc('sales_mail_result_v1',{p_actor:context.actorId,p_dispatch:context.requestId,p_revision:1,p_state:state,p_provider_ref:ref,p_code:code});if(error)throw Error('MAIL_RESULT_UNKNOWN');return read(data);}};
}
