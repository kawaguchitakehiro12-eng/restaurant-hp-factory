import 'server-only';
import {randomUUID} from 'node:crypto';
import {reconcileStripePaymentFailureV1,reconcileStripePaymentSuccessV1,reconcileStripeRefundV1} from './stripe-payment-reconcile-v1';

type Db=Parameters<typeof reconcileStripePaymentSuccessV1>[0];
type Provider=Parameters<typeof reconcileStripePaymentSuccessV1>[1]&Parameters<typeof reconcileStripeRefundV1>[1];
type Scope={actorId:string;accountId:string};
export const stripeEventIdV1=(value:unknown):value is string=>typeof value==='string'&&/^evt_[A-Za-z0-9]{1,96}$/.test(value);

export async function reconcileStripeInboxEventV1(db:Db,stripe:Provider,scope:Scope,eventId:string,approveBinding?:(operation:"payment"|"refund",id:string)=>Promise<boolean>,recoveryReservationId?:string){
 const scopeArgs={p_actor:scope.actorId,p_account:scope.accountId,p_event:eventId};
 const {data,error}=recoveryReservationId&&approveBinding
  ?await db.rpc('sales_stripe_reconcile_recovery_stage4_v1',{...scopeArgs,p_reservation:recoveryReservationId})
  :await db.rpc('sales_stripe_reconcile_context_v1',scopeArgs);
 if(error)throw Error('STRIPE_RECONCILE_CONTEXT_UNAVAILABLE');
 const context=data as {eventId:string;type:string;objectId:string;binding:
  (Omit<Parameters<typeof reconcileStripeRefundV1>[2],keyof Scope>&{operation:'refund'})|
  (Omit<Parameters<typeof reconcileStripePaymentSuccessV1>[2],keyof Scope>&{operation:'payment'})}|null;
 if(!context||context.eventId!==eventId||!context.binding)return {outcome:'unbound' as const};
 if(approveBinding){
  const binding=context.binding;
  const id=binding.operation==='payment'?binding.attemptId:binding.operation==='refund'?binding.refundId:null;
  if(!id||!await approveBinding(binding.operation,id))return {outcome:'unbound' as const};
 }
 const event={eventId,type:context.type,objectId:context.objectId};
 if(context.binding.operation==='refund')return reconcileStripeRefundV1(db,stripe,{...context.binding,...scope},event);
 if(context.binding.operation!=='payment')return {outcome:'review' as const};
 const binding={...context.binding,...scope};
 return context.type==='payment_intent.succeeded'
  ?reconcileStripePaymentSuccessV1(db,stripe,binding,event)
  :reconcileStripePaymentFailureV1(db,stripe,binding,event);
}

export async function runStripeReconcileWorkerV1(db:Db,stripe:Provider,scope:Scope){
 const p_lease=randomUUID();
 const args={p_actor:scope.actorId,p_account:scope.accountId,p_lease};
 const {data,error}=await db.rpc('sales_claim_stripe_reconcile_v1',args);
 if(error||!Array.isArray(data)||data.length>5||!data.every(stripeEventIdV1)||new Set(data).size!==data.length){
  throw Error('STRIPE_RECONCILE_CLAIM_FAILED');
 }
 const counts={saved:0,retry:0,review:0,unrecorded:0};
 for(const p_event of data){
  const result=await reconcileStripeInboxEventV1(db,stripe,scope,p_event).catch(()=>({outcome:'unknown'}));
  const p_outcome=result.outcome==='saved'?'saved':result.outcome==='review'?'review':'retry';
  try{
   const finished=await db.rpc('sales_finish_stripe_reconcile_v1',{...args,p_event,p_outcome});
   if(finished.error||finished.data!==true){counts.unrecorded++;continue;}
   counts[p_outcome]++;
  }catch{counts.unrecorded++;}
 }
 return counts;
}
