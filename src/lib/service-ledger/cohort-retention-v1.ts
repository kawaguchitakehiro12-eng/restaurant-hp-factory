import {civilDate} from '@/lib/operations/model';
export type ServiceIntervalV1={hpId:string;contractId:string;startedAt:string;endedAt:string|null};
/** Explicit instants only. Never invent midnight from a legacy contract's date-only start. */
function instant(value:string){
 const m=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
 if(!m)throw Error('RETENTION_INSTANT_INVALID');civilDate(value.slice(0,10));const ms=Date.parse(m[1]+m[3]);if(!Number.isFinite(ms))throw Error('RETENTION_INSTANT_INVALID');
 return BigInt(ms)*BigInt(1000000)+BigInt((m[2]??'').padEnd(9,'0'));
}
export function cohortRetentionV1(intervals:readonly ServiceIntervalV1[],periodStart:string,periodEndExclusive:string,asOf:string){
 const start=instant(civilDate(periodStart)+'T00:00:00+09:00'),end=instant(civilDate(periodEndExclusive)+'T00:00:00+09:00'),now=instant(asOf);if(end<=start)throw Error('RETENTION_PERIOD_INVALID');
 const base={definition:'period_start_hp_continuity_v1' as const,periodStart,periodEndExclusive,asOf,finalized:now>=end};
 if(now<start)return{...base,status:'not_started' as const,cohortHpCount:null,retainedHpCount:null,ratePercent:null};
 const cutoff=now<end?now:end,seen=new Map<string,string>(),groups=new Map<string,{start:bigint;end:bigint|null}[]>();
 for(const i of intervals){
  if(!i.hpId||!i.contractId)throw Error('RETENTION_IDENTITY_INVALID');const from=instant(i.startedAt),until=i.endedAt===null?null:instant(i.endedAt);if(until!==null&&until<=from)throw Error('RETENTION_INTERVAL_INVALID');
  const key=JSON.stringify(i),previous=seen.get(i.contractId);if(previous){if(previous!==key)throw Error('RETENTION_CONTRACT_CONFLICT');continue;}seen.set(i.contractId,key);
  groups.set(i.hpId,[...(groups.get(i.hpId)??[]),{start:from,end:until}]);
 }
 let cohortHpCount=0,retainedHpCount=0;
 for(const values of groups.values()){
  values.sort((a,b)=>a.start<b.start?-1:a.start>b.start?1:0);
  const member=values.find(i=>i.start<=start&&(i.end===null||i.end>start));if(!member)continue;cohortHpCount++;
  let coveredUntil=member.end;
  for(const i of values){if(coveredUntil===null)break;if(i.start>coveredUntil)break;if(i.end===null||i.end>coveredUntil)coveredUntil=i.end;}
  // End exactly at the closing JST boundary is that period's churn, not retained stock.
  if(coveredUntil===null||coveredUntil>cutoff)retainedHpCount++;
 }
 return{...base,status:cohortHpCount===0?'no_cohort' as const:now<end?'provisional' as const:'final' as const,cohortHpCount,retainedHpCount,ratePercent:cohortHpCount===0?null:Math.round(retainedHpCount*10000/cohortHpCount)/100};
}
