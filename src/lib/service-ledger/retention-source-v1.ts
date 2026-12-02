import {civilDate} from '@/lib/operations/model';
import {cohortRetentionV1,type ServiceIntervalV1} from './cohort-retention-v1';
import {contractEndInstant} from './lifecycle';
/** Fail closed on incomplete historical timestamps or exceptional annulments; never fabricate a rate. */
export function retentionFromSourceV1(raw:unknown,start:string,end:string,asOf:string){
 const source=raw as {role?:unknown;complete?:unknown;items?:unknown};
 if(!source||source.role!=='owner'||typeof source.complete!=='boolean'||!Array.isArray(source.items))throw Error('RETENTION_SOURCE_INVALID');
 if(!source.complete)return{status:'incomplete_data' as const,ratePercent:null};
 const intervals:ServiceIntervalV1[]=[];
 for(const value of source.items){
  if(!value||typeof value!=='object')throw Error('RETENTION_SOURCE_INVALID');
  const r=value as Record<string,unknown>;
  if(typeof r.id!=='string'||typeof r.hpId!=='string'||!['active','cancellation_requested','ended','cancelled'].includes(String(r.state)))throw Error('RETENTION_SOURCE_INVALID');
  if(r.state==='cancelled'||r.endKind==='exceptional'||typeof r.establishedAt!=='string'||typeof r.startOn!=='string')return{status:'incomplete_data' as const,ratePercent:null};
  civilDate(r.startOn);
  const established=Date.parse(r.establishedAt);
  if(!Number.isFinite(established)||new Date(established+9*3600000).toISOString().slice(0,10)!==r.startOn)return{status:'incomplete_data' as const,ratePercent:null};
  if(r.endOn!==null&&typeof r.endOn!=='string')throw Error('RETENTION_SOURCE_INVALID');
  if(['ended','cancellation_requested'].includes(String(r.state))&&r.endOn===null)return{status:'incomplete_data' as const,ratePercent:null};
  intervals.push({hpId:r.hpId,contractId:r.id,startedAt:r.establishedAt,endedAt:r.endOn===null?null:new Date(contractEndInstant(r.endOn as string)).toISOString()});
 }
 return cohortRetentionV1(intervals,start,end,asOf);
}
