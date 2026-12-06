import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {createStripeDispatchRepositoryV1,dispatchReservedStripeV1} from '@/lib/service-ledger/stripe-dispatch-v1';
import {readStripeSandboxDispatchConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(data:unknown,status:number)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 try{
  const config=readStripeSandboxDispatchConfig();
  if(!config)return reply({error:'サンドボックスの決済処理は準備中です。'},503);
  const {operation,id,...extra}=await readOperatorJson(request,1000);
  if(Object.keys(extra).length||!supportUuid(id)||(operation!=='payment'&&operation!=='refund'))throw new OperatorInputError('台帳の予約を確認してください。');
  const {user,db,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const repository=createStripeDispatchRepositoryV1(db,{actorId:user.id,reauthenticatedAt,sessionId});
  const stripe=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  const result=await dispatchReservedStripeV1(repository,stripe,operation,id);
  return reply({...result,testOnly:true},result.outcome==='unknown'?503:result.outcome==='blocked'?409:200);
 }catch(error){
  if(error instanceof OperatorInputError||error instanceof CustomerAccessError)return reply({error:'台帳と再認証を確認してください。'},error.status);
  return reply({outcome:'unknown'},503);
 }
}
