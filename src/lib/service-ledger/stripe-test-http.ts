import 'server-only';
import type {StripeTestTransport} from './stripe-test';
import {isStripeTestServerKey} from './stripe-sandbox-config';
/** Fixed provider/version, test key only, no automatic retry, no redirect or arbitrary URL. */
export const STRIPE_TEST_API_VERSION='2026-11-18.endive';
const objectPath=/^\/v1\/(?:customers(?:\/cus_[A-Za-z0-9]+)?|setup_intents(?:\/seti_[A-Za-z0-9]+)?|payment_intents(?:\/pi_[A-Za-z0-9]+(?:\/confirm)?)?|refunds(?:\/re_[A-Za-z0-9]+)?|payment_methods\/pm_[A-Za-z0-9]+|charges\/ch_[A-Za-z0-9]+|balance_transactions\/txn_[A-Za-z0-9]+)$/;
export function createStripeTestTransport(key:string,request:typeof fetch=globalThis.fetch):StripeTestTransport{
 if(!isStripeTestServerKey(key))throw Error('STRIPE_TEST_KEY_REQUIRED');
 return async(method,path,fields,headers)=>{
  if(!objectPath.test(path)||!['GET','POST'].includes(method)||headers.Authorization!=='Bearer '+key||Object.keys(headers).some(k=>!['Authorization','Idempotency-Key'].includes(k)))throw Error('STRIPE_TEST_REQUEST_DENIED');
  const confirm=/^\/v1\/payment_intents\/pi_[A-Za-z0-9]+\/confirm$/.test(path);
  if(confirm&&(method!=='POST'||Object.keys(fields).length!==1||fields.use_stripe_sdk!=='true'))throw Error('STRIPE_TEST_REQUEST_DENIED');
  if(method==='POST'&&!confirm&&!['/v1/customers','/v1/setup_intents','/v1/payment_intents','/v1/refunds'].includes(path))throw Error('STRIPE_TEST_REQUEST_DENIED');
  if(method==='GET'&&Object.keys(fields).length)throw Error('STRIPE_TEST_GET_BODY_DENIED');
  if(method==='POST'&&!/^[A-Za-z0-9:_-]{16,200}$/.test(headers['Idempotency-Key']??''))throw Error('STRIPE_IDEMPOTENCY_REQUIRED');
  // Even trusted callers cannot send raw card data through this server transport.
  if(Object.keys(fields).some(k=>/^payment_method_types(?:\[|$)/.test(k)))throw Error('STRIPE_LEGACY_METHOD_TYPES_DENIED');
  const isCardChangeReference=(key:string)=>key==='metadata[card_change_id]'&&method==='POST'&&path==='/v1/setup_intents'&&
   /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(fields[key]);
  if(Object.keys(fields).some(k=>/card|cvc|pan|number/i.test(k)&&!isCardChangeReference(k)))throw Error('STRIPE_RAW_CARD_DATA_DENIED');
  const encoded=new URLSearchParams(fields).toString();if(encoded.length>64000)throw Error('STRIPE_REQUEST_LIMIT');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{
   const response=await request('https://api.stripe.com'+path,{method,redirect:'error',cache:'no-store',signal:controller.signal,headers:{...headers,'Stripe-Version':STRIPE_TEST_API_VERSION,...(method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(method==='POST'?{body:encoded}:{})});
   if(Number(response.headers.get('content-length')??0)>1000000)throw Error('STRIPE_RESPONSE_LIMIT');
   const reader=response.body?.getReader();if(!reader)throw Error('STRIPE_RESPONSE_EMPTY');let size=0;const chunks:Uint8Array[]=[];
   try{for(;;){const value=await reader.read();if(value.done)break;size+=value.value.byteLength;if(size>1000000)throw Error('STRIPE_RESPONSE_LIMIT');chunks.push(value.value);}}finally{await reader.cancel().catch(()=>{});}
   const payload=JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string,unknown>;
   if(!response.ok){
    // Only a verified test PaymentIntent gives a definitive decline result. Other HTTP/network failures remain unknown.
    const error=payload.error as Record<string,unknown>|undefined,pi=error?.payment_intent as Record<string,unknown>|undefined;
    if(response.status===402&&pi?.object==='payment_intent'&&pi.livemode===false)return pi;
    throw Error('STRIPE_HTTP_UNKNOWN');
   }
   if(!payload||Array.isArray(payload)||typeof payload!=='object')throw Error('STRIPE_RESPONSE_INVALID');
   return payload;
  }catch{throw Error('STRIPE_RESULT_UNKNOWN_RECONCILE_BEFORE_RETRY');}finally{clearTimeout(timer);}
 };
}
