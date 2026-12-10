import {runStripeAutopayV1} from '@/lib/service-ledger/stripe-autopay-v1';
import {isStage4StripeReservation} from '@/lib/service-ledger/stage4-stripe-reservation';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {createStripeDispatchRepositoryV1,dispatchReservedStripeV1} from '@/lib/service-ledger/stripe-dispatch-v1';
import {readStripeSandboxOwnerDispatchConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(data:unknown,status:number)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 try{
  const config=readStripeSandboxOwnerDispatchConfig();
  if(!config)return reply({error:'サンドボックスの決済処理は準備中です。'},503);
  const {operation,id,...extra}=await readOperatorJson(request,1000);
  const integrated=process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206';
  const scheduled=operation==='scheduled'&&integrated&&id===undefined;
  if(Object.keys(extra).length||!scheduled&&(!supportUuid(id)||(operation!=='payment'&&operation!=='refund'))){
   throw new OperatorInputError('台帳の予約を確認してください。');
  }
  const {user,db,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const repository=createStripeDispatchRepositoryV1(db,{actorId:user.id,reauthenticatedAt,sessionId});
  const stripe=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  if(scheduled){
   const data=await runStripeAutopayV1(db,user.id,async attemptId=>
    await isStage4StripeReservation(db,'payment',attemptId)
     ?dispatchReservedStripeV1(repository,stripe,'payment',attemptId)
     :{outcome:'blocked'},true);
   return reply({data,testOnly:true},data.review?503:200);
  }
  if(!supportUuid(id)||(operation!=='payment'&&operation!=='refund'))throw new OperatorInputError('台帳の予約を確認してください。');
  if(integrated&&!await isStage4StripeReservation(db,operation,id))return reply({outcome:'blocked'},409);
  const result=await dispatchReservedStripeV1(repository,stripe,operation,id);
  return reply({...result,testOnly:true},result.outcome==='unknown'?503:result.outcome==='blocked'?409:200);
 }catch(error){
  if(error instanceof OperatorInputError||error instanceof CustomerAccessError)return reply({error:'台帳と再認証を確認してください。'},error.status);
  return reply({outcome:'unknown'},503);
 }
}
