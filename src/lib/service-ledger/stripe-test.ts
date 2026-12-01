import 'server-only';
import {createHmac,timingSafeEqual} from 'node:crypto';
/** No default fetch or environment reads. Only an explicitly supplied test transport can run. */
export type StripeTestTransport=(method:'GET'|'POST',path:string,fields:Record<string,string>,headers:Record<string,string>)=>Promise<Record<string,unknown>>;
export class StripeTestPayments{
 constructor(private key:string,private send:StripeTestTransport){if(!/^sk_test_[A-Za-z0-9]+$/.test(key))throw Error('STRIPE_TEST_KEY_REQUIRED');}
 private async call(method:'GET'|'POST',path:string,fields:Record<string,string>,requestId?:string){
  if(requestId&&!/^[a-zA-Z0-9:_-]{16,200}$/.test(requestId))throw Error('STRIPE_IDEMPOTENCY_INVALID');
  try{const result=await this.send(method,path,fields,{Authorization:'Bearer '+this.key,...(requestId?{'Idempotency-Key':requestId}:{})});
   if(result.livemode!==false)throw Error('STRIPE_TEST_OBJECT_REQUIRED');return result;
  }catch(e){if(e instanceof Error&&e.message==='STRIPE_TEST_OBJECT_REQUIRED')throw e;throw Error('STRIPE_RESULT_UNKNOWN_RECONCILE_BEFORE_RETRY');}
 }
 async createCardSetup(customer:string,hpId:string,requestId:string){
  if(!/^cus_[A-Za-z0-9]+$/.test(customer)||!/^[a-zA-Z0-9_-]{1,100}$/.test(hpId))throw Error('STRIPE_SETUP_INPUT');
  return this.call('POST','/v1/setup_intents',{customer,usage:'off_session','payment_method_types[0]':'card','metadata[hp_id]':hpId},requestId);
 }
 async verifyCardSetup(id:string,customer:string,hpId:string){
  if(!/^seti_[A-Za-z0-9]+$/.test(id))throw Error('STRIPE_SETUP_INPUT');
  const result=await this.call('GET','/v1/setup_intents/'+id,{}),metadata=result.metadata as Record<string,unknown>|undefined;
  if(result.status!=='succeeded'||result.customer!==customer||metadata?.hp_id!==hpId||typeof result.payment_method!=='string'||!/^pm_[A-Za-z0-9]+$/.test(result.payment_method))throw Error('STRIPE_SETUP_NOT_VERIFIED');
  return {setupId:id,methodId:result.payment_method,verified:true as const};
 }
 /** Requires a durable DB attempt reservation before calling. Reuse its key on reconciliation. */
 async charge(input:{attemptId:string;customer:string;method:string;amountYen:number;idempotencyKey:string}){
  if(!/^[0-9a-f-]{36}$/i.test(input.attemptId)||!/^cus_[A-Za-z0-9]+$/.test(input.customer)||!/^pm_[A-Za-z0-9]+$/.test(input.method)||!Number.isSafeInteger(input.amountYen)||input.amountYen<1)throw Error('STRIPE_CHARGE_INPUT');
  const result=await this.call('POST','/v1/payment_intents',{amount:String(input.amountYen),currency:'jpy',customer:input.customer,payment_method:input.method,off_session:'true',confirm:'true','metadata[attempt_id]':input.attemptId},input.idempotencyKey);
  if(result.amount!==input.amountYen||result.currency!=='jpy')throw Error('STRIPE_AMOUNT_MISMATCH');return result;
 }
}
/** Verify raw bytes before JSON parsing; duplicate event IDs are subsequently claimed in Postgres. */
export function verifyStripeTestWebhook(raw:Uint8Array,signature:string,secret:string,nowSeconds:number){
 if(!/^whsec_[A-Za-z0-9]+$/.test(secret)||raw.length>1_000_000||!Number.isFinite(nowSeconds)||signature.length>4096)throw Error('STRIPE_WEBHOOK_INVALID');
 const fields=signature.split(',').map(v=>v.trim().split('=')),timestamps=fields.filter(v=>v[0]==='t'),sigs=fields.filter(v=>v[0]==='v1').map(v=>v[1]);
 if(timestamps.length!==1||!/^\d+$/.test(timestamps[0][1])||Math.abs(nowSeconds-Number(timestamps[0][1]))>300)throw Error('STRIPE_WEBHOOK_STALE');
 const expected=createHmac('sha256',secret).update(timestamps[0][1]+'.').update(raw).digest();
 if(!sigs.some(v=>/^[a-f0-9]{64}$/.test(v)&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw Error('STRIPE_WEBHOOK_SIGNATURE');
 const event=JSON.parse(Buffer.from(raw).toString('utf8')) as Record<string,unknown>;
 if(event.livemode!==false||typeof event.id!=='string'||!/^evt_[A-Za-z0-9]+$/.test(event.id))throw Error('STRIPE_TEST_OBJECT_REQUIRED');
 return event;
}
