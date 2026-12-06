import {runStripeAutopayV1} from '@/lib/service-ledger/stripe-autopay-v1';
import {verifySchedulerSignatureV1} from '@/lib/service-ledger/scheduler-v1';
import {createStripeDispatchRepositoryV1,dispatchReservedStripeV1} from '@/lib/service-ledger/stripe-dispatch-v1';
import {readStripeSandboxDispatchConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {createAdminDbClient} from '@/lib/supabase/admin';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(process.env.STRIPE_SANDBOX_AUTOPAY_ENABLED!=='true')return reply({error:'サンドボックス自動処理は準備中です。'},503);
 try{
  const config=readStripeSandboxDispatchConfig();
  const actorId=process.env.STRIPE_SANDBOX_AUTOPAY_OWNER_ID;
  if(!config||!supportUuid(actorId))return reply({error:'設定を確認してください。'},503);
  if(request.body||!verifySchedulerSignatureV1('',request.headers.get('x-sakupage-time'),
   request.headers.get('x-sakupage-signature'),process.env.STRIPE_SANDBOX_AUTOPAY_KEY,Date.now(),'stripe-autopay')){
   return reply({error:'認証できません。'},401);
  }
  const db=createAdminDbClient();
  const repo=createStripeDispatchRepositoryV1(db,{actorId});
  const stripe=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  const data=await runStripeAutopayV1(db,actorId,id=>dispatchReservedStripeV1(repo,stripe,'payment',id));
  return reply({data,testOnly:true},data.review?503:200);
 }catch{return reply({outcome:'unknown'},503);}
}
