import {createAdminDbClient} from '@/lib/supabase/admin';
import {ledgerPreviewEnabled,schedulerRecoveryEnabled} from '@/lib/service-ledger/config';
import {verifySchedulerSignatureV1} from '@/lib/service-ledger/scheduler-v1';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(state:string,status=200)=>Response.json({state,testOnly:true},{status,headers:{'Cache-Control':'private, no-store'}});

/** Monitoring capability only. It never claims, resumes or authorizes a scheduled job. */
export async function GET(request:Request){
 if(!ledgerPreviewEnabled()||process.env.SALES_LEDGER_MONITOR_ENABLED!=='true')return reply('disabled',503);
 if(new URL(request.url).search||!verifySchedulerSignatureV1('',request.headers.get('x-sakupage-time'),
  request.headers.get('x-sakupage-signature'),process.env.SALES_LEDGER_MONITOR_KEY,Date.now(),'ledger-health')){
  return reply('unauthorized',401);
 }
 const owner=process.env.SERVICE_LEDGER_SCHEDULER_OWNER_ID,configured=process.env.SALES_LEDGER_MONITOR_MAX_AGE_MINUTES??'';
 const maxAge=Number(configured);
 if(!supportUuid(owner)||!/^\d{1,5}$/.test(configured)||maxAge<1||maxAge>10080)return reply('unavailable',503);
 try{
  const db=createAdminDbClient();
  const staff=await db.from('service_staff').select('role').eq('user_id',owner).eq('active',true).maybeSingle();
  if(staff.error||staff.data?.role!=='owner')return reply('unavailable',503);
  const unresolved=schedulerRecoveryEnabled()
   ?await db.rpc('sales_unresolved_runs_v2',{p_actor:owner})
   :await db.from('sales_job_runs').select('state').in('state',['running','unknown']).limit(2);
  if(unresolved.error||!Array.isArray(unresolved.data)||unresolved.data.length>1)return reply('unavailable',503);
  if(unresolved.data.length)return reply('unresolved',503);
  const result=await db.from('sales_job_runs').select('finished_at').eq('state','completed')
   .is('next_after',null).order('finished_at',{ascending:false}).limit(1);
  if(result.error||!Array.isArray(result.data)||result.data.length>1)return reply('unavailable',503);
  const finished=result.data[0]?.finished_at;
  if(!finished)return reply('missing',503);
  const elapsed=Date.now()-Date.parse(finished);
  if(!Number.isFinite(elapsed)||elapsed<0)return reply('unavailable',503);
  if(elapsed>=maxAge*60_000)return reply('stale',503);
  return reply('healthy');
 }catch{return reply('unavailable',503);}
}
