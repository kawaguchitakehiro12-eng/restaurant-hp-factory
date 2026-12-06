import 'server-only';
import {supportUuid} from './support-v1';
import type {StripeTestPayments} from './stripe-test';

type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};
type Candidate=Parameters<StripeTestPayments['readPaymentFee']>[1]&{eventId:string;intentId:string};

function candidate(row:unknown):row is Candidate{
 const item=row as Partial<Candidate>|null;
 return !!item&&supportUuid(item.eventId)&&supportUuid(item.attemptId)&&typeof item.intentId==='string'&&/^pi_[A-Za-z0-9]+$/.test(item.intentId)&&
  typeof item.customer==='string'&&/^cus_[A-Za-z0-9]+$/.test(item.customer)&&Number.isSafeInteger(item.amountYen)&&Number(item.amountYen)>0;
}
export async function importStripeFeesV1(db:Db,stripe:Pick<StripeTestPayments,'readPaymentFee'>,actorId:string,after:string|null){
 const {data,error}=await db.rpc('sales_stripe_fee_candidates_v1',{p_actor:actorId,p_after:after});
 if(error||!Array.isArray(data)||data.length>3||!data.every(candidate))throw Error('STRIPE_FEE_CANDIDATES');
 let saved=0,pending=0;
 for(const row of data){
  try{
   const fee=await stripe.readPaymentFee(row.intentId,row);
   const receipt=await db.rpc('sales_record_stripe_fee_v1',{p_actor:actorId,p_event:row.eventId,p_intent:row.intentId,
    p_reference:fee.reference,p_fee:fee.fee,p_created:fee.createdAt});
   if(receipt.error||receipt.data!==true)throw Error('STRIPE_FEE_WRITE_UNKNOWN');
   saved++;
  }catch{pending++;}
 }
 return {saved,pending,nextAfter:data.length===3?data[2].eventId:null};
}
