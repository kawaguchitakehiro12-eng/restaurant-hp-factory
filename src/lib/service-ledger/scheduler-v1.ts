import 'server-only';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {supportUuid} from './support-v1';
import {runHpJobsV1} from './hp-jobs-v1';
type Db=Parameters<typeof runHpJobsV1>[0];
/** Exact bytes signed with a dedicated 256-bit key, bounded timestamp; DB claim prevents replay. */
export function verifySchedulerSignatureV1(body:string,timestamp:string|null,signature:string|null,key:string|undefined,now=Date.now()){
 if(!key||!/^[a-f0-9]{64}$/.test(key)||!Number.isFinite(now)||body.length>300||!timestamp||!/^\d{13}$/.test(timestamp)||!signature||!/^[a-f0-9]{64}$/.test(signature)||Math.abs(now-Number(timestamp))>60000)return false;
 const expected=createHmac('sha256',Buffer.from(key,'hex')).update('SAKUPAGE_LEDGER_JOBS_V1\n'+timestamp+'\n'+body).digest();return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
export async function runScheduledLedgerPageV1(db:Db,actorId:string,runId:string){
 if(!supportUuid(actorId)||!supportUuid(runId))throw Error('SCHEDULER_ID_INVALID');
 const claim=await db.rpc('sales_job_run_v1',{p_actor:actorId,p_run:runId,p_action:'claim',p_data:{}});
 if(claim.error)throw Error(claim.error.code==='PT409'?'SCHEDULER_UNRESOLVED_RUN':'SCHEDULER_CLAIM_UNKNOWN');
 const c=claim.data as Record<string,unknown>|null;
 if(c?.runId!==runId||typeof c.replayed!=='boolean'||!['running','completed','unknown'].includes(String(c.state))||(c.after!==null&&typeof c.after!=='string'))throw Error('SCHEDULER_CLAIM_UNKNOWN');
 if(c.replayed)return{runId,outcome:'already_claimed' as const,state:c.state as 'running'|'completed'|'unknown'};
 if(c.state!=='running')throw Error('SCHEDULER_CLAIM_UNKNOWN');
 let nextAfter:string|null=null,outcome:'complete'|'unknown'='complete';const summary={sites:0,followUp:0,review:0};
 try{
  const page=await db.rpc('sales_due_sites_v1',{p_actor:actorId,p_after:c.after,p_limit:5});if(page.error)throw Error();const p=page.data as {items?:unknown;hasMore?:unknown};
  if(!p||!Array.isArray(p.items)||p.items.length>5||typeof p.hasMore!=='boolean'||(p.hasMore&&p.items.length!==5))throw Error();
  let previous=c.after??'';
  for(const id of p.items){if(typeof id!=='string'||!id||id.length>200||id<=previous)throw Error();previous=id;}
  for(const site of p.items as string[]){const result=await runHpJobsV1(db,actorId,site,3);summary.sites++;
   if(result.outcome==='unknown'||result.outcome==='denied'||result.outcome==='conflict')throw Error();
   if(result.outcome==='needs_owner_review')summary.review++;if(result.outcome==='limit_reached')summary.followUp++;
  }
  nextAfter=p.hasMore?(p.items as string[]).at(-1)!:null;
 }catch{outcome='unknown';}
 const saved=await db.rpc('sales_job_run_v1',{p_actor:actorId,p_run:runId,p_action:outcome==='complete'?'complete':'unknown',p_data:{nextAfter:outcome==='complete'?nextAfter:null,summary}});
 const receipt=saved.data as Record<string,unknown>|null;
 if(saved.error||receipt?.runId!==runId||receipt.saved!==true||receipt.state!==(outcome==='complete'?'completed':'unknown'))return{runId,outcome:'unknown' as const,...summary};
 return{runId,outcome,...summary};
}
