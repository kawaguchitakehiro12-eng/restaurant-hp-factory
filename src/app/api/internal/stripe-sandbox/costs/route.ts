import {verifySchedulerSignatureV1} from '@/lib/service-ledger/scheduler-v1';
import {importStripeFeesV1} from '@/lib/service-ledger/stripe-cost-import-v1';
import {readStripeSandboxConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {StripeTestPayments} from '@/lib/service-ledger/stripe-test';
import {createStripeTestHttpV1} from '@/lib/service-ledger/stripe-test-http-v1';
import {STRIPE_TEST_API_VERSION} from '@/lib/service-ledger/stripe-test-http';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {createAdminDbClient} from '@/lib/supabase/admin';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(process.env.STRIPE_SANDBOX_COSTS_ENABLED!=='true')return reply({state:'disabled'},503);
 try{
  const params=new URL(request.url).searchParams,after=params.get('after'),actor=process.env.STRIPE_SANDBOX_COSTS_OWNER_ID;
  if(!supportUuid(actor))return reply({state:'disabled'},503);
  if(params.size>(after===null?0:1)||after!==null&&!supportUuid(after))return reply({state:'invalid'},400);
  if(request.body||!verifySchedulerSignatureV1(after??'',request.headers.get('x-sakupage-time'),request.headers.get('x-sakupage-signature'),
   process.env.STRIPE_SANDBOX_COSTS_KEY,Date.now(),'stripe-costs'))return reply({state:'unauthorized'},401);
  const config=readStripeSandboxConfig();
  if(!config)return reply({state:'disabled'},503);
  const stripe=new StripeTestPayments(config.key,createStripeTestHttpV1({...config,apiVersion:STRIPE_TEST_API_VERSION},fetch));
  return reply({data:await importStripeFeesV1(createAdminDbClient(),stripe,actor,after),testOnly:true});
 }catch{return reply({state:'unconfirmed'},503);}
}
