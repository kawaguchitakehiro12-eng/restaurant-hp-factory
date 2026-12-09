import 'server-only';
import {randomUUID} from 'node:crypto';
import {supportUuid} from './support-v1';

type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};
type Job={siteId:string;documentId:string};
function isJob(value:unknown):value is Job{
 const entry=value as Partial<Job>|null;
 return !!entry&&typeof entry.siteId==='string'&&/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(entry.siteId)&&supportUuid(entry.documentId);
}
export async function runDocumentArchiveJobsV1(db:Db,actorId:string,archive:(job:Job)=>Promise<unknown>,siteId?:string){
 const args={p_actor:actorId,p_lease:randomUUID()};
 const {data,error}=siteId
  ?await db.rpc('sales_document_archive_claim_stage3_v1',{...args,p_site:siteId})
  :await db.rpc('sales_document_archive_claim_v1',args);
 if(error||!Array.isArray(data)||data.length>3||!data.every(job=>isJob(job)&&(!siteId||job.siteId===siteId))||new Set(data.map(job=>job.documentId)).size!==data.length)throw Error('DOCUMENT_ARCHIVE_CLAIM');
 const counts={saved:0,retry:0,review:0,unknown:0};
 for(const job of data){
  let p_success=false;
  try{await archive(job);p_success=true;}catch{/* The persisted reservation is used for recovery. */}
  try{
   const result=await db.rpc('sales_document_archive_finish_v1',{...args,p_document:job.documentId,p_success});
   const outcome=result.data;
   if(!result.error&&(outcome==='saved'||outcome==='retry'||outcome==='review'))counts[outcome]++;
   else counts.unknown++;
  }catch{counts.unknown++;}
 }
 return counts;
}
