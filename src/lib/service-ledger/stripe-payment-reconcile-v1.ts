import 'server-only';
import type {StripeTestPayments} from './stripe-test';

type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};
type Binding={actorId:string;accountId:string;attemptId:string;customer:string;amountYen:number};
type Event={eventId:string;type:string;objectId:string};
const retryableDeclines=new Set(['insufficient_funds','issuer_not_available','processing_error','try_again_later']);
const nonRetryableDeclines=new Set(['expired_card','incorrect_number','invalid_number','lost_card','stolen_card']);

/** Called with a server-resolved attempt and account-bound test transport. */
export async function reconcileStripePaymentSuccessV1(db:Db,stripe:Pick<StripeTestPayments,'retrievePaymentIntent'>,
 binding:Binding,event:Event){
 if(event.type!=='payment_intent.succeeded'||!/^evt_[A-Za-z0-9]+$/.test(event.eventId)){
  return {outcome:'review' as const};
 }
 try{
  const intent=await stripe.retrievePaymentIntent(event.objectId,binding);
  if(intent.status!=='succeeded'||intent.amount_received!==binding.amountYen)return{outcome:'review' as const};
  return outcomeFromReceipt(await db.rpc('sales_apply_stripe_payment_success_v1',{
   p_actor:binding.actorId,p_account:binding.accountId,p_event:event.eventId,p_attempt:binding.attemptId,
   p_intent:event.objectId,p_customer:binding.customer,p_amount:binding.amountYen,
  }));
 }catch{return{outcome:'unknown' as const};}
}

export async function reconcileStripePaymentFailureV1(db:Db,stripe:Pick<StripeTestPayments,'retrievePaymentIntent'>,binding:Binding,event:Event){
 if(event.type!=='payment_intent.payment_failed'||!/^evt_[A-Za-z0-9]+$/.test(event.eventId))return{outcome:'review' as const};
 try{
  const intent=await stripe.retrievePaymentIntent(event.objectId,binding);
  const error=intent.last_payment_error as {type?:unknown;code?:unknown;decline_code?:unknown}|null;
  if(intent.status!=='requires_payment_method'||intent.amount_received!==0||!error){
   return{outcome:'review' as const};
  }
  const authenticationFailed=intent.confirmation_method==='manual'&&error.code==='payment_intent_authentication_failure'&&
   (error.type==='card_error'||error.type==='invalid_request_error');
  if(!authenticationFailed&&error.type!=='card_error')return{outcome:'review' as const};
  const code=authenticationFailed?'payment_intent_authentication_failure':error.decline_code??error.code;
  if(typeof code!=='string'||(!authenticationFailed&&!retryableDeclines.has(code)&&!nonRetryableDeclines.has(code)))return{outcome:'review' as const};
  const result=await db.rpc('sales_apply_stripe_payment_failure_v1',{
   p_actor:binding.actorId,p_account:binding.accountId,p_event:event.eventId,p_attempt:binding.attemptId,p_intent:event.objectId,
   p_customer:binding.customer,p_amount:binding.amountYen,p_retryable:authenticationFailed||retryableDeclines.has(code),
  });
  return outcomeFromReceipt(result);
 }catch{return{outcome:'unknown' as const};}
}

type RefundBinding=Parameters<StripeTestPayments['refund']>[0]&{actorId:string;accountId:string};
export async function reconcileStripeRefundV1(db:Db,stripe:Pick<StripeTestPayments,'refund'>,binding:RefundBinding,event:Event){
 if(!['refund.created','refund.updated','refund.failed'].includes(event.type)||!/^evt_[A-Za-z0-9]+$/.test(event.eventId)
  ||!/^re_[A-Za-z0-9]+$/.test(event.objectId))return{outcome:'review' as const};
 try{
  // Passing the exact object ID selects only the readback path, never a new refund.
  const refund=await stripe.refund(binding,event.objectId);
  if(refund.refundId!==event.objectId||refund.amountYen!==binding.amountYen||!['pending','succeeded','failed'].includes(refund.state)){
   return{outcome:'review' as const};
  }
  return outcomeFromReceipt(await db.rpc('sales_apply_stripe_refund_v1',{
   p_actor:binding.actorId,p_account:binding.accountId,p_event:event.eventId,p_request:binding.refundId,p_ref:event.objectId,
   p_intent:binding.intentId,p_customer:binding.customer,p_amount:binding.amountYen,p_state:refund.state,
  }));
 }catch{return{outcome:'unknown' as const};}
}

function outcomeFromReceipt({data,error}:{data:unknown;error:unknown}){
 const receipt=data as {saved?:unknown;replayed?:unknown}|null;
 if(error||(receipt?.saved!==true&&receipt?.replayed!==true))return{outcome:'unknown' as const};
 return{outcome:'saved' as const,replayed:receipt.replayed===true};
}
