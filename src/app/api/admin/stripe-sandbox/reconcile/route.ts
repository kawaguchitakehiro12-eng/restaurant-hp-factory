import {isStage4StripeReservation} from '@/lib/service-ledger/stage4-stripe-reservation';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {reconcileStripeInboxEventV1,stripeEventIdV1} from '@/lib/service-ledger/stripe-reconcile-worker-v1';
import {readStripeInboxImportConfig,readStripeSandboxOwnerDispatchConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 try{
  const config=readStripeSandboxOwnerDispatchConfig();
  if(!config||process.env.STRIPE_SANDBOX_RECONCILE_ENABLED!=='true')return reply({error:'台帳照合は準備中です。'},503);
  const integrated=process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206';
  if(integrated&&!readStripeInboxImportConfig())return reply({error:'署名付き受信記録を確認してください。'},503);
  const {eventId,recoveryReservationId,...extra}=await readOperatorJson(request,500);
  if(Object.keys(extra).length||!stripeEventIdV1(eventId)||
   (recoveryReservationId!==undefined&&(!integrated||typeof recoveryReservationId!=='string'||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(recoveryReservationId)))){
   throw new OperatorInputError('照合対象を確認してください。');
  }
  const {user,db}=await requireFreshLedgerOwner();
  const provider=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  const result=await reconcileStripeInboxEventV1(db,provider,{actorId:user.id,accountId:config.accountId},eventId,
   integrated?(operation,id)=>isStage4StripeReservation(db,operation,id):undefined,recoveryReservationId);
  if(result.outcome==='unbound')return reply({outcome:'review'},409);
  return reply({...result,testOnly:true},result.outcome==='saved'?200:result.outcome==='review'?409:503);
 }catch(error){
  if(error instanceof CustomerAccessError||error instanceof OperatorInputError)return reply({error:'入力と再認証を確認してください。'},error.status);
  return reply({outcome:'unknown'},503);
 }
}
