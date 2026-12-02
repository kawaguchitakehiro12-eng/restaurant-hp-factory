import 'server-only';
import {randomUUID} from 'node:crypto';
import {todayJst} from '@/lib/operations/model';
import {canonicalPortalSnapshot} from './portal-snapshot';
import {planHpJobsV1} from './job-plan-v1';
import {runLifecycleBatchV1} from './lifecycle-runner-v1';
import {issuePeriodV4} from './invoice-period-v4';
type Db=Parameters<typeof issuePeriodV4>[0];
/** No provider/scheduler. Owner verified by caller and independently by every read/write RPC. */
export async function readHpJobsV1(db:Db,actorId:string,siteId:string){
 const {data,error}=await db.rpc('sales_snapshot_v2',{p_actor:actorId,p_site:siteId});if(error)throw Error('JOB_SNAPSHOT_UNAVAILABLE');
 const snapshot=canonicalPortalSnapshot({data,checkedOn:todayJst()},siteId);if(snapshot.role!=='owner')throw Error('JOB_OWNER_REQUIRED');
 // Query only dedupe metadata for the current requested reminder, not all mail/history.
 const current=snapshot.contracts.filter(c=>c.state==='active'&&c.reminderOn),keys=current.map(c=>'contract:'+c.id+':reminder:'+c.reminderOn);
 let known:string[]=[];
 if(keys.length){
  const {data:records,error:mailError}=await db.rpc('sales_job_reminders_v1',{p_actor:actorId,p_site:siteId});
  if(mailError||!Array.isArray(records)||records.some(x=>typeof x!=='string'))throw Error('JOB_REMINDER_STATE_UNAVAILABLE');known=records;
 }
 return planHpJobsV1(snapshot,known);
}
export async function runHpJobsV1(db:Db,actorId:string,siteId:string,maxSteps=3){
 if(!Number.isSafeInteger(maxSteps)||maxSteps<1||maxSteps>5)throw Error('JOB_LIMIT_INVALID');
 const results:unknown[]=[];
 for(let i=0;i<maxSteps;i++){
  // Re-read after each commit: an end transition changes the contract revision used by final billing.
  let plan;try{plan=await readHpJobsV1(db,actorId,siteId);}catch{return {outcome:'unknown',results};}
  const job=plan.jobs[0];if(!job)return {outcome:'complete',results};
  if(job.kind==='billing_conflict')return {outcome:'needs_owner_review',results,conflict:job};
  const requestId=randomUUID();
  const result=job.kind==='invoice'?await issuePeriodV4(db,{actorId,siteId,contractId:job.contractId,period:job.period,revision:job.revision,invoiceId:randomUUID(),requestId}):(await runLifecycleBatchV1(db,actorId,[{siteId,contractId:job.contractId,revision:job.revision}],()=>requestId))[0];
  results.push({...result,kind:job.kind});if(result.outcome!=='saved')return {outcome:result.outcome,results};
 }
 return {outcome:'limit_reached',results};
}
