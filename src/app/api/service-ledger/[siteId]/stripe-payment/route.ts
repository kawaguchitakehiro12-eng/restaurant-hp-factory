import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {readStripeSandboxDispatchConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {maintenanceStartBlocked} from '@/lib/service-ledger/maintenance-v1';

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const providerStates=['requires_action','requires_confirmation','requires_payment_method','processing','succeeded'];

export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 if(process.env.STRIPE_SANDBOX_CUSTOMER_PAYMENT_ENABLED!=='true'||process.env.STRIPE_SANDBOX_WEBHOOK_ENABLED!=='true'||
  process.env.STRIPE_SANDBOX_RECONCILE_WORKER_ENABLED!=='true')return reply({outcome:'disabled'},503);
 try{
  const config=readStripeSandboxDispatchConfig();
  if(!config)return reply({outcome:'disabled'},503);
  const {siteId}=await params;
  if(!/^synthetic-stripe-[a-z0-9-]{1,80}$/.test(siteId))return reply({outcome:'disabled'},503);
  const {action,invoiceId,attemptId,revision,...extra}=await readOperatorJson(request,500);
  if(Object.keys(extra).length||!supportUuid(invoiceId)||
   !(action==='start'&&supportUuid(attemptId)&&typeof revision==='number'&&Number.isSafeInteger(revision)&&revision>0||
     action==='resume'&&revision===undefined&&(attemptId===undefined||supportUuid(attemptId)))){
   return reply({outcome:'invalid'},400);
  }
  const {user,db,role}=await requireLedgerHpAccess(siteId);
  if(role!=='customer')return reply({outcome:'denied'},403);
  if(action==='start'&&maintenanceStartBlocked())return reply({outcome:'maintenance'},503);
  const args={p_actor:user.id,p_site:siteId,p_invoice:invoiceId,p_attempt:attemptId??null,p_revision:revision??null};
  const rpc=(fields:Record<string,unknown>)=>db.rpc('sales_stripe_customer_payment_v1',{...args,...fields});
  let {data,error}=await rpc({p_action:action});
  if(error)return reply({outcome:error.code==='PT409'?'conflict':'unknown'},error.code==='42501'?403:error.code==='PT409'?409:503);
  const provider=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  if(data?.outcome==='claimed'){
   if(!supportUuid(attemptId))return reply({outcome:'unknown'},503);
   const created=await provider.startCustomerPayment({attemptId,customer:data.customer,method:data.method,
    amountYen:data.amountYen,idempotencyKey:data.idempotencyKey});
   if(!providerStates.includes(String(created.status)))return reply({outcome:'unknown'},503);
   ({data,error}=await rpc({p_action:'record',p_intent:created.id,p_status:created.status}));
   if(error)return reply({outcome:'unknown'},503);
  }
  if(data?.outcome!=='submitted'){
   const outcome=['none','succeeded','failed','blocked'].includes(data?.outcome)?data.outcome:'unknown';
   return reply({outcome},outcome==='unknown'?503:200);
  }
  const binding={attemptId:data.attemptId,customer:data.customer,amountYen:data.amountYen};
  const intent=await provider.resumeCustomerPayment(data.intentId,binding);
  if(intent.status==='requires_action'&&typeof intent.client_secret==='string'&&intent.client_secret.startsWith(data.intentId+'_secret_')){
   return reply({outcome:'requires_action',attemptId:data.attemptId,clientSecret:intent.client_secret,publishableKey:config.publishableKey});
  }
  return reply({outcome:'awaiting_ledger',attemptId:data.attemptId});
 }catch(error){
  return reply({outcome:'unknown'},error instanceof CustomerAccessError||error instanceof OperatorInputError?error.status:503);
 }
}
