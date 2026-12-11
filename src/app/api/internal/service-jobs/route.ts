import {NextResponse} from 'next/server';
import {ledgerPreviewEnabled,schedulerRecoveryEnabled} from '@/lib/service-ledger/config';
import {verifySchedulerSignatureV1,runScheduledLedgerPageV1} from '@/lib/service-ledger/scheduler-v1';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {supportUuid} from '@/lib/service-ledger/support-v1';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 const integrated=process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206';
 const fixtureOnly=integrated&&process.env.SALES_STAGE5_FIXTURE_SCHEDULER_ENABLED==='true'&&schedulerRecoveryEnabled();
 const enabled=integrated?fixtureOnly:process.env.SERVICE_LEDGER_SCHEDULER_ENABLED==='true';
 if(!ledgerPreviewEnabled()||!enabled)return reply({error:'未有効です。'},503);
 try{if(request.headers.get('content-type')!=='application/json'||Number(request.headers.get('content-length')??0)>300)return reply({error:'入力形式が不正です。'},400);
  const reader=request.body?.getReader();if(!reader)return reply({error:'入力形式が不正です。'},400);let bytes=0,body='';const decoder=new TextDecoder('utf-8',{fatal:true});try{while(true){const r=await reader.read();if(r.done)break;bytes+=r.value.length;if(bytes>300){await reader.cancel();return reply({error:'入力形式が不正です。'},400);}body+=decoder.decode(r.value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
  if(!verifySchedulerSignatureV1(body,request.headers.get('x-sakupage-time'),request.headers.get('x-sakupage-signature'),process.env.SERVICE_LEDGER_SCHEDULER_KEY))return reply({error:'認証できません。'},401);
  const input=JSON.parse(body);if(!input||Array.isArray(input)||Object.keys(input).some(k=>k!=='runId')||!supportUuid(input.runId))return reply({error:'入力形式が不正です。'},400);
  const actor=process.env.SERVICE_LEDGER_SCHEDULER_OWNER_ID;if(!supportUuid(actor))return reply({error:'設定を確認してください。'},503);
  const db=createAdminDbClient();
  const data=await runScheduledLedgerPageV1(db,actor,input.runId,async(runId,actorId)=>{
   const {data,error}=await db.from('sales_job_runs').select('state,next_after').eq('id',runId).eq('actor_id',actorId).maybeSingle();
   if(error)throw Error('SCHEDULER_RECEIPT_UNAVAILABLE');
   return data;
  },schedulerRecoveryEnabled(),fixtureOnly);
  return reply({data,testOnly:true},data.outcome==='unknown'||('state'in data&&data.state==='unknown')?503:'state'in data&&data.state==='running'?409:200);
 }catch{return reply({error:'処理記録を確認してください。',outcome:'unknown'},503);}
}
