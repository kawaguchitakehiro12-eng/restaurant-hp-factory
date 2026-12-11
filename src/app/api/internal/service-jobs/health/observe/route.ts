import {createAdminDbClient} from '@/lib/supabase/admin';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {verifySchedulerSignatureV1} from '@/lib/service-ledger/scheduler-v1';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const status=(code:number)=>new Response(null,{status:code,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(!ledgerPreviewEnabled()||process.env.SALES_LEDGER_MONITOR_ENABLED!=='true'||
  process.env.SALES_LEDGER_MONITOR_REPORT_ENABLED!=='true')return status(503);
 try{
  const reader=request.body?.getReader();
  if(!reader)return status(400);
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,body='';
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    bytes+=value.length;
    if(bytes>120){await reader.cancel();return status(413);}
    body+=decoder.decode(value,{stream:true});
   }
   body+=decoder.decode();
  }finally{reader.releaseLock();}
  const timestamp=request.headers.get('x-sakupage-time');
  const key=process.env.SALES_LEDGER_MONITOR_REPORT_KEY;
  if(!key||key===process.env.SALES_LEDGER_MONITOR_KEY)return status(503);
  if(!verifySchedulerSignatureV1(body,timestamp,request.headers.get('x-sakupage-signature'),
   key,Date.now(),'ledger-health-report'))return status(401);
  let data:unknown;
  try{data=JSON.parse(body);}catch{return status(400);}
  if(!data||typeof data!=='object'||Object.keys(data).length!==1||!('state' in data)||
   typeof data.state!=='string'||!['healthy','missing','stale','unresolved','unavailable'].includes(data.state))return status(400);
  const owner=process.env.SERVICE_LEDGER_SCHEDULER_OWNER_ID;
  if(!supportUuid(owner))return status(503);
  const {data:receipt,error}=await createAdminDbClient().rpc('sales_scheduler_health_observe_v1',{
   p_owner:owner,p_observed_at:new Date(Number(timestamp)).toISOString(),p_state:data.state,
  });
  if(error||typeof receipt?.recorded!=='boolean')return status(503);
  return status(204);
 }catch{return status(503);}
}
