import 'server-only';
import {createHash} from 'node:crypto';
import {supportUuid} from './support-v1';

type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};
type Job={invoiceId:string;revision:number;kind:'normal'|'retry_1'|'retry_2';pendingId:string|null};
function isJob(data:unknown):data is Job{
 const row=data as Partial<Job>|null;
 return !!row&&supportUuid(row.invoiceId)&&Number.isSafeInteger(row.revision)&&Number(row.revision)>0&&
  (row.kind==='normal'||row.kind==='retry_1'||row.kind==='retry_2')&&(row.pendingId===null||supportUuid(row.pendingId));
}
function reservationId(job:Job){
 const hex=createHash('sha256').update('sakupage-stripe-autopay-v1:'+job.invoiceId+':'+job.kind).digest('hex');
 return hex.slice(0,8)+'-'+hex.slice(8,12)+'-8'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32);
}

/** Bounded test-only scheduling; financial results are applied separately from dispatch. */
export async function runStripeAutopayV1(db:Db,actorId:string,dispatch:(id:string)=>Promise<{outcome:string}>,stage4Fixture=false){
 if(!supportUuid(actorId))throw Error('STRIPE_AUTOPAY_ACTOR');
 const counts={submitted:0,blocked:0,review:0};
 const {data,error}=await db.rpc(stage4Fixture?'sales_stripe_autopay_due_stage4_v1':'sales_stripe_autopay_due_v1',{p_actor:actorId});
 if(error||!Array.isArray(data)||data.length>5||!data.every(isJob)||new Set(data.map(row=>row.invoiceId)).size!==data.length){
  throw Error('STRIPE_AUTOPAY_DISCOVERY');
 }
 for(const row of data){
  try{
   const id=row.pendingId??reservationId(row);
   if(!row.pendingId){
    const reserved=await db.rpc('sales_request_payment_v2',{p_actor:actorId,p_invoice:row.invoiceId,p_kind:row.kind,p_request:id,p_revision:row.revision});
    const receipt=reserved.data as {attemptId?:unknown;state?:unknown;replayed?:unknown}|null;
    if(reserved.error||receipt?.attemptId!==id||typeof receipt.replayed!=='boolean'){counts.review++;continue;}
    if(receipt.state==='blocked'){counts.blocked++;continue;}
    if(receipt.state!=='pending'){counts.review++;continue;}
   }
   const result=await dispatch(id);
   if(result.outcome==='submitted')counts.submitted++;
   else if(result.outcome==='blocked')counts.blocked++;
   else counts.review++;
  }catch{counts.review++;}
 }
 return counts;
}
