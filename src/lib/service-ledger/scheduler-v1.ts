import 'server-only';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {supportUuid} from './support-v1';
import {runHpJobsV1} from './hp-jobs-v1';
type Db=Parameters<typeof runHpJobsV1>[0];
type ReadFinishedRun=(runId:string,actorId:string)=>Promise<{state:unknown;next_after:unknown}|null>;
/** Exact bytes signed with a dedicated 256-bit key, bounded timestamp; DB claim prevents replay. */
const schedulerScopes={ledger:'SAKUPAGE_LEDGER_JOBS_V1','stripe-autopay':'SAKUPAGE_STRIPE_AUTOPAY_V1',
 'stripe-reconcile':'SAKUPAGE_STRIPE_RECONCILE_V1','stripe-costs':'SAKUPAGE_STRIPE_COSTS_V1',
 'document-archive':'SAKUPAGE_DOCUMENT_ARCHIVE_V1','document-backup':'SAKUPAGE_DOCUMENT_BACKUP_V1',
 'ledger-health':'SAKUPAGE_LEDGER_HEALTH_V1','ledger-health-report':'SAKUPAGE_LEDGER_HEALTH_REPORT_V1'} as const;
export function verifySchedulerSignatureV1(body:string,timestamp:string|null,signature:string|null,key:string|undefined,now=Date.now(),scope:keyof typeof schedulerScopes='ledger'){
 if(!key||!/^[a-f0-9]{64}$/.test(key)||!Number.isFinite(now)||body.length>300||!timestamp||!/^\d{13}$/.test(timestamp)||!signature||!/^[a-f0-9]{64}$/.test(signature)||Math.abs(now-Number(timestamp))>60000)return false;
 const prefix=schedulerScopes[scope];
 const expected=createHmac('sha256',Buffer.from(key,'hex')).update(prefix+'\n'+timestamp+'\n'+body).digest();return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
export async function runScheduledLedgerPageV1(db:Db,actorId:string,runId:string,readFinishedRun?:ReadFinishedRun,recoveryEnabled=false,fixtureOnly=false){
 if(!supportUuid(actorId)||!supportUuid(runId))throw Error('SCHEDULER_ID_INVALID');
 const claim=await db.rpc(recoveryEnabled?'sales_job_run_v2':'sales_job_run_v1',{p_actor:actorId,p_run:runId,p_action:'claim',p_data:{}});
 if(claim.error)throw Error(claim.error.code==='PT409'?'SCHEDULER_UNRESOLVED_RUN':'SCHEDULER_CLAIM_UNKNOWN');
 const c=claim.data as Record<string,unknown>|null;
 if(c?.runId!==runId||typeof c.replayed!=='boolean'||(c.after!==null&&typeof c.after!=='string'))throw Error('SCHEDULER_CLAIM_UNKNOWN');
 const state=c.state;
 if(state!=='running'&&state!=='completed'&&state!=='unknown')throw Error('SCHEDULER_CLAIM_UNKNOWN');
 if(c.replayed)return{runId,outcome:'already_claimed' as const,state};
 if(c.state!=='running')throw Error('SCHEDULER_CLAIM_UNKNOWN');
 let nextAfter:string|null=null,outcome:'complete'|'unknown'='complete';const summary={sites:0,followUp:0,review:0};
 try{
  const page=fixtureOnly
   ?{data:{items:['synthetic-stripe-notice-qa-20261207'],hasMore:false},error:null}
   :await db.rpc('sales_due_sites_v1',{p_actor:actorId,p_after:c.after,p_limit:5});
  if(page.error)throw Error();
  const p=page.data as {items?:unknown;hasMore?:unknown};
  if(!p||!Array.isArray(p.items)||p.items.length>5||typeof p.hasMore!=='boolean'||(p.hasMore&&p.items.length!==5))throw Error();
  let previous=c.after??'';
  for(const id of p.items){if(typeof id!=='string'||!id||id.length>200||id<=previous)throw Error();previous=id;}
  for(const site of p.items as string[]){const result=await runHpJobsV1(db,actorId,site,3);summary.sites++;
   if(result.outcome==='unknown'||result.outcome==='denied'||result.outcome==='conflict')throw Error();
   if(result.outcome==='needs_owner_review')summary.review++;if(result.outcome==='limit_reached')summary.followUp++;
  }
  nextAfter=p.hasMore?(p.items as string[]).at(-1)!:null;
 }catch{outcome='unknown';}
 const expectedState=outcome==='complete'?'completed':'unknown';
 try{
  const saved=await db.rpc('sales_job_run_v1',{p_actor:actorId,p_run:runId,p_action:outcome==='complete'?'complete':'unknown',p_data:{nextAfter:outcome==='complete'?nextAfter:null,summary}});
  const receipt=saved.data as Record<string,unknown>|null;
  if(!saved.error&&receipt?.runId===runId&&receipt.saved===true&&receipt.state===expectedState)return{runId,outcome,...summary};
 }catch{
  // An uncertain write is followed only by a read of the durable receipt.
 }
 if(outcome==='complete'&&readFinishedRun){
  try{
   const retained=await readFinishedRun(runId,actorId);
   if(retained?.state==='completed'&&retained.next_after===nextAfter)return{runId,outcome,...summary};
  }catch{
   // Leave the run unresolved when the readback itself is unavailable.
  }
 }
 return{runId,outcome:'unknown' as const,...summary};
}
