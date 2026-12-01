import {civilDate,firstCancellationDate,month} from '@/lib/operations/model';
import type {HpContract,LedgerInvoice,PriceSnapshot,PaymentAttempt} from './model';
const money=(n:number)=>{if(!Number.isSafeInteger(n)||n<0)throw Error('LEDGER_MONEY_INVALID');return n;};
export function validateContract(c:HpContract){
 validatePrice(c.price);if(!c.id||!c.hpId||!c.customerAccountId||!['pending','active','cancellation_requested','ended','cancelled'].includes(c.state))throw Error('LEDGER_CONTRACT_INVALID');
 if(c.state==='pending'){if(c.startOn!==null||c.endOn!==null)throw Error('LEDGER_PENDING_CONTRACT_INVALID');return c;}
 if(c.startOn===null)throw Error('LEDGER_CONTRACT_START_MISSING');civilDate(c.startOn);
 if(c.endOn!==null){civilDate(c.endOn);const[y,m]=c.endOn.split('-').map(Number);if((c.state!=='cancelled'&&c.endOn<firstCancellationDate(c.startOn))||(c.state!=='cancelled'&&c.endOn!==new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)))throw Error('LEDGER_CONTRACT_END_INVALID');}
 if((c.state==='active'&&c.endOn!==null)||((c.state==='ended'||c.state==='cancellation_requested')&&c.endOn===null))throw Error('LEDGER_CONTRACT_STATE_MISMATCH');return c;
}
export function validatePrice(p:PriceSnapshot){
 for(const n of [p.netYen,p.taxBps,p.taxYen,p.grossYen])money(n);
 if(typeof p.version!=='string'||!p.version.trim()||p.taxBps>10000||!Number.isSafeInteger(p.netYen+p.taxYen)||p.netYen+p.taxYen!==p.grossYen)throw Error('LEDGER_PRICE_SNAPSHOT_INVALID');
 return p; // Tax rounding is preserved from the invoice snapshot, never recomputed historically.
}
export function paymentSchedule(serviceMonth:string){const[y,m]=month(serviceMonth).split('-').map(Number);const at=(offset:number,day:number)=>new Date(Date.UTC(y,m-1+offset,day)).toISOString().slice(0,10);return {normal:at(1,20),retry1:at(1,25),retry2:at(2,5)};}
export function invoiceIdentity(hpId:string,contractId:string,serviceMonth:string){month(serviceMonth);if(!hpId||!contractId)throw Error('LEDGER_ID_INVALID');return JSON.stringify([hpId,serviceMonth]);}
export function invoiceBalance(i:LedgerInvoice){validatePrice(i.price);for(const n of [i.paidYen,i.refundedYen,i.creditedYen])money(n);if(i.refundedYen>i.paidYen||i.creditedYen>i.price.grossYen)throw Error('LEDGER_ALLOCATION_INVALID');const settled=i.paidYen-i.refundedYen;if(!Number.isSafeInteger(settled+i.creditedYen))throw Error('LEDGER_MONEY_OVERFLOW');const delta=i.price.grossYen-i.creditedYen-settled;return {outstandingYen:i.state==='issued'?Math.max(0,delta):0,overpaymentYen:i.state==='issued'?Math.max(0,-delta):0};}
export function validateInvoiceSet(invoices:readonly LedgerInvoice[]){const ids=new Set<string>(),periods=new Set<string>();for(const i of invoices){const key=invoiceIdentity(i.hpId,i.contractId,i.serviceMonth);if(ids.has(i.id)||periods.has(key))throw Error('LEDGER_DUPLICATE_INVOICE');ids.add(i.id);periods.add(key);civilDate(i.dueOn);invoiceBalance(i);}return invoices;}
export function collectionAssessment(contract:HpContract,invoices:readonly LedgerInvoice[],today:string){
 civilDate(today);validateContract(contract);validateInvoiceSet(invoices);const own=invoices.filter(i=>i.hpId===contract.hpId);
 const overdue=own.filter(i=>i.state==='issued'&&i.arrearsConfirmedAt!==null&&Number.isFinite(Date.parse(i.arrearsConfirmedAt))&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date(i.arrearsConfirmedAt))<=today&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date(i.arrearsConfirmedAt))>=paymentSchedule(i.serviceMonth).retry2&&invoiceBalance(i).outstandingYen>0);
 const months=new Set(overdue.map(i=>i.serviceMonth)).size,outstandingYen=own.reduce((sum,i)=>sum+invoiceBalance(i).outstandingYen,0);money(outstandingYen);
 const minimum=contract.startOn!==null&&today<firstCancellationDate(contract.startOn);
 return {overdueMonths:months,outstandingYen,oldestUnpaidMonth:overdue.map(i=>i.serviceMonth).sort()[0]??null,minimumTerm:minimum,
  action:contract.state==='pending'?'none':['ended','cancelled'].includes(contract.state)?(months?'collect_only':'none'):minimum?(months?'minimum_term_collection_only':'none'):months>=6?'force_end_candidate':months>=3?'suspension_candidate':months?'remind':'none',requiresOwnerAction:!minimum&&!['ended','cancelled'].includes(contract.state)&&contract.state!=='pending'&&months>=3};
}
/** This never executes a payment. In-flight/unknown attempts must be reconciled first. */
export function automaticPaymentStep(serviceMonth:string,today:string,completed:readonly ('normal'|'retry_1'|'retry_2')[],inFlight:boolean){civilDate(today);const s=paymentSchedule(serviceMonth);if(inFlight)return null;for(const [step,date]of [['normal',s.normal],['retry_1',s.retry1],['retry_2',s.retry2]] as const)if(!completed.includes(step))return today===date?{step,on:date}:null;return null;}
export function customerArrearsPaymentAllowed(i:LedgerInvoice,finalRetryFailed:boolean,inFlight:boolean){return i.state==='issued'&&invoiceBalance(i).outstandingYen>0&&i.arrearsConfirmedAt!==null&&Number.isFinite(Date.parse(i.arrearsConfirmedAt))&&finalRetryFailed&&!inFlight;}
export function invoiceMonthAllowed(c:HpContract,serviceMonth:string){month(serviceMonth);if(c.state==='pending'||!c.startOn)return false;civilDate(c.startOn);if(c.endOn)civilDate(c.endOn);return serviceMonth>=c.startOn.slice(0,7)&&(!c.endOn||serviceMonth<=c.endOn.slice(0,7));}
export function recontractAllowed(hpId:string,invoices:readonly LedgerInvoice[]){validateInvoiceSet(invoices);return invoices.filter(i=>i.hpId===hpId).every(i=>invoiceBalance(i).outstandingYen===0);}
/** Plan only; a DB-unique claim and verified Stripe adapter are mandatory before dispatch. */
export function planAutomaticPayment(invoice:LedgerInvoice,today:string,attempts:readonly PaymentAttempt[],methodRevision=1){
 if(invoice.state!=='issued'||invoiceBalance(invoice).outstandingYen===0)return null;
 const own=attempts.filter(a=>a.invoiceId===invoice.id);
 if(own.some(a=>!['failed','blocked'].includes(a.state)||(a.retryable!==true&&(a.methodRevision??1)===methodRevision)))return null;
 const completed=own.filter(a=>['normal','retry_1','retry_2'].includes(a.kind)).map(a=>a.kind as 'normal'|'retry_1'|'retry_2');
 if(new Set(completed).size!==completed.length)throw Error('LEDGER_DUPLICATE_ATTEMPT');
 const step=automaticPaymentStep(invoice.serviceMonth,today,completed,false);
 return step?{invoiceId:invoice.id,...step,amountYen:invoiceBalance(invoice).outstandingYen,idempotencyKey:JSON.stringify([invoice.id,'automatic',step.step])}:null;
}

/** Result-unknown and in-flight are never formal debt. A skipped non-retryable card is final only on/after the final day. */
export function formalArrearsDecision(serviceMonth:string,today:string,finalState:'failed'|'blocked'|'pending'|'processing'|'unknown'|'succeeded'|null){civilDate(today);return today>=paymentSchedule(serviceMonth).retry2&&(finalState==='failed'||finalState==='blocked');}
export function collectionGraceElapsed(kind:'suspend'|'force_end',emailSentAt:string|null,portalPublishedAt:string|null,now:number){if(!Number.isFinite(now)||!emailSentAt||!portalPublishedAt)return false;const email=Date.parse(emailSentAt),portal=Date.parse(portalPublishedAt);return Number.isFinite(email)&&Number.isFinite(portal)&&now>=Math.max(email,portal)+(kind==='suspend'?7:14)*86400000;}
