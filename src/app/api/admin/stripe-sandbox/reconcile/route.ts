import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {reconcileStripeInboxEventV1,stripeEventIdV1} from '@/lib/service-ledger/stripe-reconcile-worker-v1';
import {readStripeSandboxDispatchConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 try{
  const config=readStripeSandboxDispatchConfig();
  if(!config||process.env.STRIPE_SANDBOX_RECONCILE_ENABLED!=='true')return reply({error:'台帳照合は準備中です。'},503);
  const {eventId,...extra}=await readOperatorJson(request,500);
  if(Object.keys(extra).length||!stripeEventIdV1(eventId)){
   throw new OperatorInputError('照合対象を確認してください。');
  }
  const {user,db}=await requireFreshLedgerOwner();
  const provider=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  const result=await reconcileStripeInboxEventV1(db,provider,{actorId:user.id,accountId:config.accountId},eventId);
  if(result.outcome==='unbound')return reply({outcome:'review'},409);
  return reply({...result,testOnly:true},result.outcome==='saved'?200:result.outcome==='review'?409:503);
 }catch(error){
  if(error instanceof CustomerAccessError||error instanceof OperatorInputError)return reply({error:'入力と再認証を確認してください。'},error.status);
  return reply({outcome:'unknown'},503);
 }
}
