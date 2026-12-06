import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {CardChangeCoordinator} from '@/lib/service-ledger/card-change-coordinator';
import {createCardChangeRepository} from '@/lib/service-ledger/card-change-repository';
import {maintenanceStartBlocked} from '@/lib/service-ledger/maintenance-v1';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {isStripeSandboxFixture,readStripeSandboxConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
}});

export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 try{
  const {siteId}=await params;
  if(process.env.STRIPE_SANDBOX_CARD_CHANGE_ENABLED!=='true'||!isStripeSandboxFixture(siteId))return reply({state:'disabled'},503);
  const config=readStripeSandboxConfig();
  if(!config)return reply({state:'disabled'},503);
  const {action,requestId,...extra}=await readOperatorJson(request,256);
  if(Object.keys(extra).length||!supportUuid(requestId)||(action!=='start'&&action!=='resume'&&action!=='verify')){
   throw new OperatorInputError('カード変更の操作を確認してください。');
  }
  const {user,db,role}=await requireLedgerHpAccess(siteId);
  if(role!=='customer')return reply({state:'denied'},403);
  if(action==='start'&&maintenanceStartBlocked())return reply({state:'maintenance'},503);
  const repository=createCardChangeRepository(db);
  const context=await repository.context(user.id,siteId,requestId,action==='start');
  const stripe=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  const coordinator=new CardChangeCoordinator(context,repository.repo,stripe);
  const result=action==='verify'?await coordinator.verify():await coordinator.start(action==='start');
  return reply(result.state==='requires_card'?{...result,publishableKey:config.publishableKey}:result);
 }catch(error){
  if(error instanceof CustomerAccessError||error instanceof OperatorInputError)return reply({state:'denied'},error.status);
  if(error instanceof Error&&error.message==='CARD_CHANGE_DENIED')return reply({state:'denied'},403);
  if(error instanceof Error&&error.message==='CARD_CHANGE_CONFLICT')return reply({state:'conflict'},409);
  return reply({state:'unconfirmed'},503);
 }
}
