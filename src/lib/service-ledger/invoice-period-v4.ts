import 'server-only';
import {supportUuid} from './support-v1';
import {civilDate} from '@/lib/operations/model';
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string}|null}>};
type Command={actorId:string;siteId:string;contractId:string;period:string;revision:number;invoiceId:string;requestId:string};
/** Internal exact-contract issuance; no charge, mail send, public endpoint or scheduler activation. */
export async function issuePeriodV4(db:Db,c:Command){
 if(![c.actorId,c.contractId,c.invoiceId,c.requestId].every(supportUuid)||!c.siteId||c.siteId.length>200||!Number.isSafeInteger(c.revision)||c.revision<1||civilDate(c.period)!==c.period||!c.period.endsWith('-01'))throw Error('INVOICE_COMMAND_INVALID');
 try{const {data,error}=await db.rpc('sales_issue_period_v4',{p_actor:c.actorId,p_site:c.siteId,p_contract:c.contractId,p_period:c.period,p_revision:c.revision,p_invoice:c.invoiceId,p_request:c.requestId});
  if(error)return {outcome:error.code==='42501'?'denied':error.code==='PT409'?'conflict':'unknown',requestId:c.requestId} as const;
  const r=data as Record<string,unknown>|null;
  if(r?.saved!==true||r.requestId!==c.requestId||!supportUuid(r.invoiceId)||!supportUuid(r.documentId)||typeof r.created!=='boolean'||typeof r.replayed!=='boolean')throw Error('INVOICE_RESULT_UNKNOWN');
  // An existing identical invoice may have a different ID; SQL validates its exact contract/month/price.
  return {outcome:'saved',requestId:c.requestId,invoiceId:r.invoiceId,documentId:r.documentId,created:r.created,replayed:r.replayed} as const;
 }catch{return {outcome:'unknown',requestId:c.requestId} as const;}
}
