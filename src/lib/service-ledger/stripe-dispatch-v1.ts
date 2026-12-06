import 'server-only';
import type {StripeTestPayments} from './stripe-test';
import {supportUuid} from './support-v1';

type Operation='payment'|'refund';
type Payment=Parameters<StripeTestPayments['charge']>[0]&{operation:'payment'};
type Refund=Parameters<StripeTestPayments['refund']>[0]&{operation:'refund'};
type Claim={outcome:'blocked'|'replayed'}|{outcome:'claimed';data:Payment|Refund};
type Receipt={state:'submitted'|'unknown';objectId?:string;providerState?:string};
type Repository={
 /** Atomically verify the canonical reservation and claim dispatch before any provider call. */
 claim(operation:Operation,id:string):Promise<Claim>;
 record(operation:Operation,id:string,result:Receipt):Promise<boolean>;
};
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};
const paymentStates=['requires_payment_method','requires_confirmation','requires_action','processing','requires_capture','canceled','succeeded'];
const refundStates=['pending','succeeded','failed'];

export function createStripeDispatchRepositoryV1(db:Db,operator:{actorId:string;reauthenticatedAt?:string;sessionId?:string}):Repository{
 return {
  async claim(operation,id){
   const {data,error}=await db.rpc('sales_claim_stripe_dispatch_v1',{p_actor:operator.actorId,p_operation:operation,p_id:id,
    p_reauth:operator.reauthenticatedAt??null,p_session:operator.sessionId??null});
   if(error||!data||typeof data!=='object')throw Error('STRIPE_DISPATCH_CLAIM_UNKNOWN');
   const receipt=data as Claim;
   if(receipt.outcome==='blocked'||receipt.outcome==='replayed')return{outcome:receipt.outcome};
   if(receipt.outcome!=='claimed'||!receipt.data||receipt.data.operation!==operation)throw Error('STRIPE_DISPATCH_CLAIM_UNKNOWN');
   return receipt;
  },
  async record(operation,id,result){
   const {data,error}=await db.rpc('sales_record_stripe_dispatch_v1',{p_actor:operator.actorId,p_operation:operation,p_id:id,
    p_state:result.state,p_object:result.objectId??null,p_provider_state:result.providerState??null});
   const receipt=data as {saved?:unknown;reservationId?:unknown;state?:unknown}|null;
   return !error&&receipt?.saved===true&&receipt.reservationId===id&&receipt.state===result.state;
  },
 };
}

/** Fixture-verified dispatch boundary. Authoritative financial results go through reconciliation. */
export async function dispatchReservedStripeV1(repository:Repository,
 stripe:Pick<StripeTestPayments,'charge'|'refund'>,operation:Operation,id:string){
 if(!supportUuid(id))throw Error('STRIPE_DISPATCH_ID_INVALID');
 try{
  const claim=await repository.claim(operation,id);
  if(claim.outcome!=='claimed')return{outcome:claim.outcome};
  const data=claim.data;
  let receipt:Receipt={state:'unknown'};
  if(data.operation===operation){
   try{
    if(data.operation==='payment'&&data.attemptId===id){
     const response=await stripe.charge(data);
     if(typeof response.id==='string'&&/^pi_[A-Za-z0-9]+$/.test(response.id)&&typeof response.status==='string'&&paymentStates.includes(response.status)){
      receipt={state:'submitted',objectId:response.id,providerState:response.status};
     }
    }else if(data.operation==='refund'&&data.refundId===id){
     const response=await stripe.refund(data);
     if(/^re_[A-Za-z0-9]+$/.test(response.refundId)&&refundStates.includes(response.state)){
      receipt={state:'submitted',objectId:response.refundId,providerState:response.state};
     }
    }
   }catch{
    // A provider mutation may have succeeded. Keep the claim and read back separately.
   }
  }
  if(!await repository.record(operation,id,receipt))return{outcome:'unknown' as const};
  return{outcome:receipt.state};
 }catch{return{outcome:'unknown' as const};}
}
