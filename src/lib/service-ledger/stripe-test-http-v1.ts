import 'server-only';
import type {StripeTestTransport} from './stripe-test';
import {createStripeTestTransport,STRIPE_TEST_API_VERSION} from './stripe-test-http';
const postFields:Record<string,string[]>={
 '/v1/customers':['metadata[account_id]'],
 '/v1/setup_intents':['customer','usage','payment_method_types[0]','metadata[hp_id]'],
 '/v1/payment_intents':['amount','currency','customer','payment_method','off_session','confirm','metadata[attempt_id]'],
 '/v1/refunds':['payment_intent','amount','metadata[refund_id]'],
};
/** Explicit injected HTTP only: no environment reads, SDK installation, live mode or provider retries. */
export function createStripeTestHttpV1(config:{key:string;accountId:string;apiVersion:string},transport:typeof fetch):StripeTestTransport{
 const {key,accountId,apiVersion}=config;
 if(!/^sk_test_[A-Za-z0-9]+$/.test(key)||!/^acct_[A-Za-z0-9]+$/.test(accountId)||apiVersion!==STRIPE_TEST_API_VERSION)throw Error('STRIPE_TEST_HTTP_CONFIGURATION');
 const send=createStripeTestTransport(key,transport);
 // The existing transport deliberately excludes these two read-only proof paths.
 async function proofGet(path:'/v1/account'|'/v1/balance'){
  try{const r=await transport('https://api.stripe.com'+path,{method:'GET',headers:{Authorization:'Bearer '+key,'Stripe-Version':apiVersion},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!r.ok||Number(r.headers.get('content-length')??0)>1000000)throw Error();const reader=r.body?.getReader();if(!reader)throw Error();let size=0;const chunks:Uint8Array[]=[];
   try{for(;;){const v=await reader.read();if(v.done)break;size+=v.value.byteLength;if(size>1000000)throw Error();chunks.push(v.value);}}finally{await reader.cancel().catch(()=>{});}
   const value:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value as Record<string,unknown>;
  }catch{throw Error('STRIPE_TEST_PROOF_UNKNOWN_RECONCILE');}
 }
 let proof:Promise<void>|null=null;
 const verify=async()=>{const account=await proofGet('/v1/account');if(account.object!=='account'||account.id!==accountId)throw Error('STRIPE_TEST_ACCOUNT_MISMATCH');const balance=await proofGet('/v1/balance');if(balance.object!=='balance'||balance.livemode!==false)throw Error('STRIPE_TEST_MODE_NOT_VERIFIED');};
 return async(method,path,fields,headers)=>{
  if(!['GET','POST'].includes(method)||Object.keys(headers).some(k=>!['Authorization','Idempotency-Key'].includes(k))||headers.Authorization!=='Bearer '+key)throw Error('STRIPE_TEST_HTTP_INPUT');
  if(method==='GET'){
   if(!/^\/v1\/(customers\/cus_|setup_intents\/seti_|payment_methods\/pm_|payment_intents\/pi_|refunds\/re_)[A-Za-z0-9]+$/.test(path)||Object.keys(fields).length||headers['Idempotency-Key'])throw Error('STRIPE_TEST_HTTP_INPUT');
  }else{
   const allowed=postFields[path];if(!allowed||Object.keys(fields).length!==allowed.length||Object.keys(fields).some(k=>!allowed.includes(k))||allowed.some(k=>typeof fields[k]!=='string'||!fields[k]||fields[k].length>5000)||!headers['Idempotency-Key']||!/^[a-zA-Z0-9:_-]{16,200}$/.test(headers['Idempotency-Key']))throw Error('STRIPE_TEST_HTTP_INPUT');
   if(fields.amount&&!/^[1-9][0-9]{0,8}$/.test(fields.amount)||fields.currency&&fields.currency!=='jpy'||fields.usage&&fields.usage!=='off_session'||fields['payment_method_types[0]']&&fields['payment_method_types[0]']!=='card'||fields.off_session&&fields.off_session!=='true'||fields.confirm&&fields.confirm!=='true')throw Error('STRIPE_TEST_HTTP_INPUT');
  }
  // Test key prefix AND an actual own-account/test-balance proof must pass before any POST.
  proof=proof??verify();await proof;
  return send(method,path,fields,headers);
 };
}
