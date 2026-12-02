import {civilDate,firstCancellationDate} from '@/lib/operations/model';
import {canonicalPortalSnapshot} from './portal-snapshot';
type Snapshot=ReturnType<typeof canonicalPortalSnapshot>;
export type HpJobV1={kind:'end'|'reminder';contractId:string;revision:number}|{kind:'invoice';contractId:string;revision:number;period:string}|{kind:'billing_conflict';period:string;contractIds:string[]};
/** Plans only. Caller must use a freshly authorized canonical owner snapshot; RPCs recheck each write. */
export function planHpJobsV1(snapshot:Snapshot,knownMailKeys:readonly string[],maxJobs=50){
 if(snapshot.role!=='owner'||!Number.isSafeInteger(maxJobs)||maxJobs<1||maxJobs>100)throw Error('JOB_PLAN_ACCESS_OR_LIMIT');
 const today=civilDate(snapshot.today),thisMonth=today.slice(0,7)+'-01',jobs:HpJobV1[]=[],mail=new Set(knownMailKeys),existing=new Map(snapshot.invoices.map(i=>[i.period,i])),periods=new Map<string,typeof snapshot.contracts>();
 let truncated=false;
 const append=(job:HpJobV1)=>{if(jobs.length>=maxJobs){truncated=true;return false;}jobs.push(job);return true;};
 for(const c of snapshot.contracts){
  if(c.state==='cancellation_requested'&&c.endOn&&today>c.endOn)append({kind:'end',contractId:c.id,revision:c.revision});
  if(c.state==='active'&&c.reminderOn&&c.startOn&&c.reminderOn===firstCancellationDate(c.startOn)&&c.reminderOn<=today&&!c.endOn&&!mail.has('contract:'+c.id+':reminder:'+c.reminderOn))append({kind:'reminder',contractId:c.id,revision:c.revision});
  if(!c.startOn||!['active','cancellation_requested','ended'].includes(c.state))continue;
  const end=c.endOn?c.endOn.slice(0,7)+'-01':thisMonth;
  for(let period=c.startOn.slice(0,7)+'-01';period<thisMonth&&period<=end;){
   if(!existing.has(period))periods.set(period,[...(periods.get(period)??[]),c]);
   // Bound the planning work; never silently skip old periods to issue newer bills.
   if(periods.size>5000){truncated=true;break;}
   const [year,month]=period.split('-').map(Number);period=String(month===12?year+1:year).padStart(4,'0')+'-'+String(month===12?1:month+1).padStart(2,'0')+'-01';
  }
 }
 for(const [period,contracts]of [...periods].sort(([a],[b])=>a.localeCompare(b))){
  const unique=[...new Map(contracts.map(c=>[c.id,c])).values()];
  if(!append(unique.length===1?{kind:'invoice',contractId:unique[0].id,revision:unique[0].revision,period}:{kind:'billing_conflict',period,contractIds:unique.map(c=>c.id)}))break;
 }
 return {jobs,truncated};
}
