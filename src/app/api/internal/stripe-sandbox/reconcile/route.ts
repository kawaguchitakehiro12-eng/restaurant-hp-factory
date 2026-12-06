import {verifySchedulerSignatureV1} from '@/lib/service-ledger/scheduler-v1';
import {runStripeReconcileWorkerV1} from '@/lib/service-ledger/stripe-reconcile-worker-v1';
import {readStripeSandboxDispatchConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {createAdminDbClient} from '@/lib/supabase/admin';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(process.env.STRIPE_SANDBOX_RECONCILE_WORKER_ENABLED!=='true')return reply({error:'自動照合は準備中です。'},503);
 try{
  const config=readStripeSandboxDispatchConfig();
  const actorId=process.env.STRIPE_SANDBOX_RECONCILE_OWNER_ID;
  if(!config||!supportUuid(actorId))return reply({error:'設定を確認してください。'},503);
  if(request.body||!verifySchedulerSignatureV1('',request.headers.get('x-sakupage-time'),
   request.headers.get('x-sakupage-signature'),process.env.STRIPE_SANDBOX_RECONCILE_KEY,Date.now(),'stripe-reconcile')){
   return reply({error:'認証できません。'},401);
  }
  const stripe=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  const data=await runStripeReconcileWorkerV1(createAdminDbClient(),stripe,{actorId,accountId:config.accountId});
  return reply({data,testOnly:true},data.unrecorded?503:200);
 }catch{return reply({outcome:'unknown'},503);}
}
