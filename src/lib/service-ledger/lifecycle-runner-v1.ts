import 'server-only';
import {supportUuid} from './support-v1';
type Candidate={siteId:string;contractId:string;revision:number};
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string}|null}>};
/** Internal bounded worker primitive. No public route, scheduler or provider dispatch is enabled. */
export async function runLifecycleBatchV1(db:Db,actorId:string,candidates:Candidate[],requestId:()=>string){
 if(!supportUuid(actorId)||candidates.length>50)throw Error('LIFECYCLE_BATCH_INVALID');
 const unique=new Set<string>();
 for(const c of candidates){if(!c.siteId||c.siteId.length>200||!supportUuid(c.contractId)||!Number.isSafeInteger(c.revision)||c.revision<1||unique.has(c.contractId))throw Error('LIFECYCLE_BATCH_INVALID');unique.add(c.contractId);}
 const results:{siteId:string;contractId:string;requestId:string;outcome:'saved'|'conflict'|'denied'|'unknown';ended?:boolean;reminderQueued?:boolean}[]=[];
 for(const c of candidates){const id=requestId();if(!supportUuid(id))throw Error('LIFECYCLE_REQUEST_INVALID');
  try{const {data,error}=await db.rpc('sales_lifecycle_tick_v1',{p_actor:actorId,p_site:c.siteId,p_contract:c.contractId,p_revision:c.revision,p_request:id});
   if(error){results.push({...c,requestId:id,outcome:error.code==='PT409'?'conflict':error.code==='42501'?'denied':'unknown'});continue;}
   const r=data as Record<string,unknown>|null;
   if(r?.saved!==true||r.requestId!==id||r.contractId!==c.contractId||!Number.isSafeInteger(r.revision)||typeof r.ended!=='boolean'||typeof r.reminderQueued!=='boolean')throw Error('LIFECYCLE_RESULT_UNKNOWN');
   results.push({siteId:c.siteId,contractId:c.contractId,requestId:id,outcome:'saved',ended:r.ended,reminderQueued:r.reminderQueued});
  }catch{results.push({siteId:c.siteId,contractId:c.contractId,requestId:id,outcome:'unknown'});}
 }
 return results;
}
