import {createHash} from 'node:crypto';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError,requireCustomerUser} from '@/lib/customer/server';
import {runStripeApplicationFlowV1} from '@/lib/service-ledger/stripe-application-flow-v1';
import {readStripeSandboxApplicationConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {currentMaintenanceStartBlocked} from '@/lib/service-ledger/maintenance-server';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});

export async function POST(request:Request){
 try{
  const config=readStripeSandboxApplicationConfig();
  if(!config)return reply({error:'カード登録は準備中です。'},503);
  const user=await requireCustomerUser();
  if(!user.email||!user.email_confirmed_at)throw new CustomerAccessError(403);
  const {token,action,consentId,requestId,...extra}=await readOperatorJson(request,1000);
  if(Object.keys(extra).length||typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)||!supportUuid(consentId)){
   throw new OperatorInputError('申込情報を確認してください。');
  }
  if((action==='start'&&requestId!==undefined)||(action==='complete'&&(!supportUuid(requestId)||requestId===consentId))||
   (action!=='start'&&action!=='complete'))throw new OperatorInputError('申込操作を確認してください。');
  if(action==='start'&&await currentMaintenanceStartBlocked())return reply({state:'maintenance'},503);
  const stripe=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  const result=await runStripeApplicationFlowV1(createAdminDbClient(),stripe,{
   id:user.id,email:user.email,emailConfirmedAt:user.email_confirmed_at,
  },createHash('sha256').update(token).digest('hex'),action==='start'?{action,consentId}:{action,consentId,requestId:requestId as string});
  if(result.state==='unknown')return reply({state:'unknown'},503);
  return reply(result.state==='requires_card'?{...result,publishableKey:config.publishableKey}:result);
 }catch(error){
  if(error instanceof OperatorInputError||error instanceof CustomerAccessError)return reply({error:'申込情報と認証状態を確認してください。'},error.status);
  const code=error instanceof Error?error.message:'';
  if(code==='APPLICATION_ACCESS_DENIED')return reply({error:'申込へのアクセス権を確認してください。'},403);
  if(code==='APPLICATION_PRECONSENT_REQUIRED'||code==='APPLICATION_CONFLICT_RELOAD')return reply({error:'契約条件と同意を確認し直してください。'},409);
  return reply({state:'unknown'},503);
 }
}
