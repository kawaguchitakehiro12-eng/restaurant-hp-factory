import 'server-only';
export {verifyStripeTestWebhook} from './stripe-test-webhook';
import {isStripeTestServerKey} from './stripe-sandbox-config';
const cardOnly={'allowed_payment_method_types[0]':'card'};
/** No default fetch or environment reads. Only an explicitly supplied test transport can run. */
export type StripeTestTransport=(method:'GET'|'POST',path:string,fields:Record<string,string>,headers:Record<string,string>)=>Promise<Record<string,unknown>>;
export class StripeTestPayments{
 constructor(private key:string,private send:StripeTestTransport){if(!isStripeTestServerKey(key))throw Error('STRIPE_TEST_KEY_REQUIRED');}
 private async call(method:'GET'|'POST',path:string,fields:Record<string,string>,requestId?:string){
  if(requestId&&!/^[a-zA-Z0-9:_-]{16,200}$/.test(requestId))throw Error('STRIPE_IDEMPOTENCY_INVALID');
  try{const result=await this.send(method,path,fields,{Authorization:'Bearer '+this.key,...(requestId?{'Idempotency-Key':requestId}:{})});
   if(result.livemode!==false)throw Error('STRIPE_TEST_OBJECT_REQUIRED');return result;
  }catch(e){if(e instanceof Error&&e.message==='STRIPE_TEST_OBJECT_REQUIRED')throw e;throw Error('STRIPE_RESULT_UNKNOWN_RECONCILE_BEFORE_RETRY');}
 }
 async createCustomer(accountId:string,requestId:string){
  if(!/^[A-Za-z0-9_-]{1,120}$/.test(accountId))throw Error('STRIPE_CUSTOMER_INPUT');
  const result=await this.call('POST','/v1/customers',{'metadata[account_id]':accountId},requestId);
  if(result.object!=='customer'||typeof result.id!=='string'||!/^cus_[A-Za-z0-9]+$/.test(result.id)||(result.metadata as Record<string,unknown>|undefined)?.account_id!==accountId)throw Error('STRIPE_CUSTOMER_NOT_VERIFIED');
  return {customerId:result.id};
 }
 async retrieveCardSetup(id:string,customer:string,hpId:string){
  if(!/^seti_[A-Za-z0-9]+$/.test(id)||!/^cus_[A-Za-z0-9]+$/.test(customer)||!/^[a-zA-Z0-9_-]{1,100}$/.test(hpId))throw Error('STRIPE_SETUP_INPUT');
  const result=await this.call('GET','/v1/setup_intents/'+id,{});
  if(result.object!=='setup_intent'||result.id!==id||result.customer!==customer||(result.metadata as Record<string,unknown>|undefined)?.hp_id!==hpId)throw Error('STRIPE_SETUP_NOT_VERIFIED');return result;
 }
 async retrieveCustomer(id:string,accountId:string){
  if(!/^cus_[A-Za-z0-9]+$/.test(id)||!/^[A-Za-z0-9_-]{1,120}$/.test(accountId))throw Error('STRIPE_CUSTOMER_INPUT');
  const result=await this.call('GET','/v1/customers/'+id,{});
  if(result.object!=='customer'||result.id!==id||result.deleted===true||(result.metadata as Record<string,unknown>|undefined)?.account_id!==accountId)throw Error('STRIPE_CUSTOMER_NOT_VERIFIED');
  return{customerId:id};
 }
 async createCardSetup(customer:string,hpId:string,requestId:string,changeId?:string){
  if(!/^cus_[A-Za-z0-9]+$/.test(customer)||!/^[a-zA-Z0-9_-]{1,100}$/.test(hpId))throw Error('STRIPE_SETUP_INPUT');
  if(changeId&&!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(changeId))throw Error('STRIPE_SETUP_INPUT');
  const result=await this.call('POST','/v1/setup_intents',{customer,usage:'off_session',...cardOnly,'metadata[hp_id]':hpId,
   ...(changeId?{'metadata[card_change_id]':changeId}:{})},requestId);
  if(result.object!=='setup_intent'||typeof result.id!=='string'||!/^seti_[A-Za-z0-9]+$/.test(result.id)||result.customer!==customer||(result.metadata as Record<string,unknown>|undefined)?.hp_id!==hpId)throw Error('STRIPE_SETUP_NOT_VERIFIED');
  if(changeId&&(result.metadata as Record<string,unknown>)?.card_change_id!==changeId)throw Error('STRIPE_SETUP_NOT_VERIFIED');
  return result;
 }
 async verifyCardSetup(id:string,customer:string,hpId:string){
  if(!/^seti_[A-Za-z0-9]+$/.test(id)||!/^cus_[A-Za-z0-9]+$/.test(customer)||!/^[a-zA-Z0-9_-]{1,100}$/.test(hpId))throw Error('STRIPE_SETUP_INPUT');
  const result=await this.retrieveCardSetup(id,customer,hpId),metadata=result.metadata as Record<string,unknown>|undefined;
  if(result.id!==id||result.object!=='setup_intent'||result.status!=='succeeded'||result.customer!==customer||metadata?.hp_id!==hpId||typeof result.payment_method!=='string'||!/^pm_[A-Za-z0-9]+$/.test(result.payment_method))throw Error('STRIPE_SETUP_NOT_VERIFIED');
  return {setupId:id,methodId:result.payment_method,verified:true as const};
 }
 async cardDetails(methodId:string,customer:string){
  if(!/^pm_[A-Za-z0-9]+$/.test(methodId)||!/^cus_[A-Za-z0-9]+$/.test(customer))throw Error('STRIPE_CARD_INPUT');
  const result=await this.call('GET','/v1/payment_methods/'+methodId,{}),card=result.card as Record<string,unknown>|undefined;
  if(result.object!=='payment_method'||result.id!==methodId||result.customer!==customer||result.type!=='card'||!card||typeof card.brand!=='string'||card.brand.length>40||typeof card.last4!=='string'||!/^\d{4}$/.test(card.last4)||!Number.isInteger(card.exp_month)||Number(card.exp_month)<1||Number(card.exp_month)>12||!Number.isInteger(card.exp_year)||Number(card.exp_year)<2000)throw Error('STRIPE_CARD_NOT_VERIFIED');
  return {methodId,customerId:customer,brand:card.brand,last4:card.last4,expiryMonth:Number(card.exp_month),expiryYear:Number(card.exp_year)};
 }
 private verifyIntent(result:Record<string,unknown>,input:{attemptId:string;customer:string;amountYen:number},id?:string){
  if(result.object!=='payment_intent'||typeof result.id!=='string'||!/^pi_[A-Za-z0-9]+$/.test(result.id)||id&&result.id!==id||result.amount!==input.amountYen||result.currency!=='jpy'||result.customer!==input.customer||(result.metadata as Record<string,unknown>|undefined)?.attempt_id!==input.attemptId)throw Error('STRIPE_INTENT_BINDING_MISMATCH_RECONCILE');
  return result;
 }
 async retrievePaymentIntent(id:string,input:{attemptId:string;customer:string;amountYen:number}){
  if(!/^pi_[A-Za-z0-9]+$/.test(id)||!/^cus_[A-Za-z0-9]+$/.test(input.customer)||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.attemptId)||!Number.isSafeInteger(input.amountYen)||input.amountYen<1)throw Error('STRIPE_INTENT_INPUT');
  return this.verifyIntent(await this.call('GET','/v1/payment_intents/'+id,{}),input,id);
 }
 async readPaymentFee(intentId:string,binding:{attemptId:string;customer:string;amountYen:number}){
  const intent=await this.retrievePaymentIntent(intentId,binding),chargeId=intent.latest_charge;
  if(intent.status!=='succeeded'||intent.amount_received!==binding.amountYen||typeof chargeId!=='string'||!/^ch_[A-Za-z0-9]+$/.test(chargeId)){
   throw Error('STRIPE_FEE_INTENT_NOT_VERIFIED');
  }
  const charge=await this.call('GET','/v1/charges/'+chargeId,{}),reference=charge.balance_transaction;
  if(charge.object!=='charge'||charge.id!==chargeId||charge.payment_intent!==intentId||charge.customer!==binding.customer||
   charge.amount_captured!==binding.amountYen||charge.currency!=='jpy'||charge.paid!==true||charge.captured!==true||
   typeof reference!=='string'||!/^txn_[A-Za-z0-9]{1,96}$/.test(reference))throw Error('STRIPE_FEE_CHARGE_NOT_VERIFIED');
  // BalanceTransaction may not expose livemode. The fixed account-proven transport and test Charge bind it.
  const movement=await this.send('GET','/v1/balance_transactions/'+reference,{}, {Authorization:'Bearer '+this.key});
  if(movement.livemode===true||movement.object!=='balance_transaction'||movement.id!==reference||movement.source!==chargeId||
   !['charge','payment'].includes(String(movement.type))||movement.currency!=='jpy'||movement.amount!==binding.amountYen||
   typeof movement.fee!=='number'||!Number.isSafeInteger(movement.fee)||movement.fee<0||
   movement.net!==binding.amountYen-movement.fee||typeof movement.created!=='number'||
   !Number.isSafeInteger(movement.created)||movement.created<=0||movement.created>Math.floor(Date.now()/1000)){
   throw Error('STRIPE_FEE_MOVEMENT_NOT_VERIFIED');
  }
  return {reference,fee:movement.fee,createdAt:new Date(movement.created*1000).toISOString()};
 }
 async startCustomerPayment(input:{attemptId:string;customer:string;method:string;amountYen:number;idempotencyKey:string}){
  await this.cardDetails(input.method,input.customer);
  const result=await this.call('POST','/v1/payment_intents',{amount:String(input.amountYen),currency:'jpy',customer:input.customer,
   payment_method:input.method,confirm:'true',confirmation_method:'manual',use_stripe_sdk:'true',...cardOnly,
   'metadata[attempt_id]':input.attemptId},input.idempotencyKey);
  return this.verifyCustomerIntent(this.verifyIntent(result,input));
 }
 async resumeCustomerPayment(id:string,input:{attemptId:string;customer:string;amountYen:number}){
  const current=this.verifyCustomerIntent(await this.retrievePaymentIntent(id,input));
  if(current.status!=='requires_confirmation')return current;
  const result=await this.call('POST','/v1/payment_intents/'+id+'/confirm',{use_stripe_sdk:'true'},'saku-customer-resume:'+input.attemptId);
  return this.verifyCustomerIntent(this.verifyIntent(result,input,id));
 }
 private verifyCustomerIntent(intent:Record<string,unknown>){
  if(intent.livemode!==false||intent.confirmation_method!=='manual')throw Error('STRIPE_CUSTOMER_INTENT_NOT_VERIFIED');
  return intent;
 }
 /** Requires a durable DB attempt reservation before calling. Reuse its key on reconciliation. */
 async charge(input:{attemptId:string;customer:string;method:string;amountYen:number;idempotencyKey:string}){
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.attemptId)||!/^cus_[A-Za-z0-9]+$/.test(input.customer)||!/^pm_[A-Za-z0-9]+$/.test(input.method)||!Number.isSafeInteger(input.amountYen)||input.amountYen<1)throw Error('STRIPE_CHARGE_INPUT');
  await this.cardDetails(input.method,input.customer);
  const result=await this.call('POST','/v1/payment_intents',{amount:String(input.amountYen),currency:'jpy',customer:input.customer,payment_method:input.method,off_session:'true',confirm:'true',...cardOnly,'metadata[attempt_id]':input.attemptId},input.idempotencyKey);
  return this.verifyIntent(result,input);
 }
 /** Requires an owner-authorized durable DB reservation; never accept these fields from a public request. */
 async refund(input:{refundId:string;intentId:string;originalAttemptId:string;customer:string;originalAmountYen:number;amountYen:number;idempotencyKey:string},existingRefundId?:string){
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.refundId)||!Number.isSafeInteger(input.amountYen)||input.amountYen<1||!Number.isSafeInteger(input.originalAmountYen)||input.amountYen>input.originalAmountYen||!/^[a-zA-Z0-9:_-]{16,200}$/.test(input.idempotencyKey)||existingRefundId&&!/^re_[A-Za-z0-9]+$/.test(existingRefundId))throw Error('STRIPE_REFUND_INPUT');
  const original=await this.retrievePaymentIntent(input.intentId,{attemptId:input.originalAttemptId,customer:input.customer,amountYen:input.originalAmountYen});
  if(original.status!=='succeeded'||original.amount_received!==input.originalAmountYen)throw Error('STRIPE_REFUND_ORIGINAL_NOT_VERIFIED');
  let result:Record<string,unknown>;
  try{result=await this.send(existingRefundId?'GET':'POST',existingRefundId?'/v1/refunds/'+existingRefundId:'/v1/refunds',existingRefundId?{}:{payment_intent:input.intentId,amount:String(input.amountYen),'metadata[refund_id]':input.refundId},{Authorization:'Bearer '+this.key,...(!existingRefundId?{'Idempotency-Key':input.idempotencyKey}:{})});}catch{throw Error('STRIPE_REFUND_UNKNOWN_RECONCILE_BEFORE_RETRY');}
  // Stripe Refund has no livemode property. Require the verified test PaymentIntent and exact binding instead.
  if(result.livemode===true||result.object!=='refund'||typeof result.id!=='string'||!/^re_[A-Za-z0-9]+$/.test(result.id)||existingRefundId&&result.id!==existingRefundId||result.payment_intent!==input.intentId||result.currency!=='jpy'||result.amount!==input.amountYen||(result.metadata as Record<string,unknown>|undefined)?.refund_id!==input.refundId||!['pending','requires_action','succeeded','failed','canceled'].includes(String(result.status)))throw Error('STRIPE_REFUND_BINDING_MISMATCH_RECONCILE');
  return {refundId:result.id,state:result.status==='succeeded'?'succeeded':result.status==='failed'||result.status==='canceled'?'failed':'pending',providerState:String(result.status),amountYen:input.amountYen};
 }
}
