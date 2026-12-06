import 'server-only';
import {createHash} from 'node:crypto';
import {supportUuid} from './support-v1';
export type DocumentFileV1={document_id:string;site_id:string;snapshot_sha:string;object_key:string;pdf_sha:string;byte_size:number;renderer:'document-v1'|'contract-v2';state:'reserved'|'verified';revision:number};
export type ArchiveIdentityV1={siteId:string;documentId:string;snapshotSha:string;renderer:DocumentFileV1['renderer']};
export type DocumentArchiveRepositoryV1={read():Promise<DocumentFileV1|null>;reserve(pdfSha:string,size:number):Promise<DocumentFileV1>;verify(record:DocumentFileV1):Promise<DocumentFileV1>};
export type PrivateDocumentStoreV1={kind:'private-documents';get(key:string):Promise<Uint8Array|null>;putIfAbsent(key:string,bytes:Uint8Array):Promise<boolean>};
const hash=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
export function originalPdfKeyV1(identity:ArchiveIdentityV1,pdfSha:string){
 if(!identity.siteId||identity.siteId.length>1000||!supportUuid(identity.documentId)||!/^[a-f0-9]{64}$/.test(identity.snapshotSha)||!/^[a-f0-9]{64}$/.test(pdfSha)||!['document-v1','contract-v2'].includes(identity.renderer))throw Error('DOCUMENT_ARCHIVE_IDENTITY');
 return 'private-documents/'+hash(identity.siteId)+'/'+identity.documentId+'/'+pdfSha+'.pdf';
}
function record(value:DocumentFileV1,identity:ArchiveIdentityV1){
 if(value.document_id!==identity.documentId||value.site_id!==identity.siteId||value.snapshot_sha!==identity.snapshotSha||value.renderer!==identity.renderer||!Number.isSafeInteger(value.byte_size)||value.byte_size<10||value.byte_size>10000000||value.object_key!==originalPdfKeyV1(identity,value.pdf_sha)||!['reserved','verified'].includes(value.state)||!Number.isSafeInteger(value.revision)||value.revision<1)throw Error('DOCUMENT_ARCHIVE_IDENTITY');return value;
}
function pdf(bytes:Uint8Array){if(!(bytes instanceof Uint8Array)||bytes.length<10||bytes.length>10000000||Buffer.from(bytes.subarray(0,5)).toString('ascii')!=='%PDF-'||!Buffer.from(bytes.subarray(-100)).toString('ascii').includes('%%EOF'))throw Error('DOCUMENT_ARCHIVE_PDF');return bytes;}
function matches(bytes:Uint8Array,value:DocumentFileV1){pdf(bytes);if(bytes.length!==value.byte_size||hash(bytes)!==value.pdf_sha)throw Error('DOCUMENT_ARCHIVE_INTEGRITY');return bytes;}
export async function loadVerifiedOriginalPdfV1(identity:ArchiveIdentityV1,repository:DocumentArchiveRepositoryV1,store:PrivateDocumentStoreV1){
 if(store.kind!=='private-documents')throw Error('DOCUMENT_PRIVATE_STORE_REQUIRED');
 const saved=await repository.read();
 if(!saved||record(saved,identity).state!=='verified')throw Error('DOCUMENT_ORIGINAL_PENDING');
 const bytes=await store.get(saved.object_key);
 if(!bytes)throw Error('DOCUMENT_ORIGINAL_MISSING');
 return new Uint8Array(matches(bytes,saved));
}
/** Original bytes are authoritative. Missing/corrupt verified objects are never silently regenerated. */
export async function archiveOriginalPdfV1(identity:ArchiveIdentityV1,repository:DocumentArchiveRepositoryV1,store:PrivateDocumentStoreV1,produce:()=>Promise<Uint8Array>){
 if(store.kind!=='private-documents')throw Error('DOCUMENT_PRIVATE_STORE_REQUIRED');
 originalPdfKeyV1(identity,'0'.repeat(64));
 let saved=await repository.read(),generated:Uint8Array|null=null;
 if(!saved){generated=pdf(new Uint8Array(await produce()));saved=await repository.reserve(hash(generated),generated.length);}
 saved=record(saved,identity);
 let bytes=await store.get(saved.object_key);
 if(!bytes){
  if(saved.state==='verified')throw Error('DOCUMENT_ORIGINAL_MISSING');
  generated=generated??pdf(new Uint8Array(await produce()));matches(generated,saved);
  await store.putIfAbsent(saved.object_key,generated);
  // A lost/contended conditional put must be reconciled with actual retained bytes.
  bytes=await store.get(saved.object_key);if(!bytes)throw Error('DOCUMENT_ARCHIVE_RESULT_UNKNOWN');
 }
 matches(bytes,saved);
 if(saved.state!=='verified'){
  const completed=record(await repository.verify(saved),identity);
  if(completed.state!=='verified'||completed.object_key!==saved.object_key||completed.pdf_sha!==saved.pdf_sha||completed.byte_size!==saved.byte_size)throw Error('DOCUMENT_ARCHIVE_RESULT_UNKNOWN');
 }
 return new Uint8Array(bytes);
}
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};
export function createDocumentArchiveRepositoryV1(db:Db,actorId:string,identity:ArchiveIdentityV1):DocumentArchiveRepositoryV1{
 if(!supportUuid(actorId))throw Error('DOCUMENT_ARCHIVE_ACTOR');originalPdfKeyV1(identity,'0'.repeat(64));
 const base={p_actor:actorId,p_site:identity.siteId,p_document:identity.documentId};
 const write=async(action:string,pdfSha:string,byteSize:number,revision:number|null)=>{const {data,error}=await db.rpc('sales_document_file_write_v1',{...base,p_action:action,p_data:{pdfSha,byteSize,renderer:identity.renderer},p_revision:revision});if(error||!data)throw Error('DOCUMENT_ARCHIVE_RECEIPT_UNKNOWN');return record(data as DocumentFileV1,identity);};
 return{async read(){const {data,error}=await db.rpc('sales_document_file_read_v1',base);if(error)throw Error('DOCUMENT_ARCHIVE_READ_UNAVAILABLE');return data?record(data as DocumentFileV1,identity):null;},reserve:(sha,size)=>write('reserve',sha,size,null),verify:r=>write('verify',r.pdf_sha,r.byte_size,r.revision)};
}
