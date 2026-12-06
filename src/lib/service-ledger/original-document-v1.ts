import 'server-only';
import {createHash} from 'node:crypto';
import {archiveOriginalPdfV1,createDocumentArchiveRepositoryV1,loadVerifiedOriginalPdfV1,type PrivateDocumentStoreV1} from './document-archive-v1';
import {supportUuid} from './support-v1';
import {renderDocumentPdfV1,type DocumentRecord} from './document-pdf-v1';
import {renderContractPdfV2} from './contract-pdf-v2';
type Db=Parameters<typeof createDocumentArchiveRepositoryV1>[0];
export async function readOriginalLedgerPdfV1(db:Db,actorId:string,siteId:string,documentId:string,store:PrivateDocumentStoreV1,mode:'archive'|'verified'='archive'){
 if(!supportUuid(actorId)||!supportUuid(documentId)||!siteId||siteId.length>1000)throw Error('DOCUMENT_ARCHIVE_IDENTITY');
 const {data,error}=await db.rpc('sales_document_get_v3',{p_actor:actorId,p_site:siteId,p_document:documentId});
 if(error||!data)throw Error((error as {code?:string}|null)?.code==='42501'?'DOCUMENT_ACCESS_DENIED':'DOCUMENT_ACCESS_UNAVAILABLE');
 const doc=data as DocumentRecord&{site_id:string};
 if(doc.id!==documentId||doc.site_id!==siteId||typeof doc.canonical!=='string'||Buffer.byteLength(doc.canonical)>700000||createHash('sha256').update(doc.canonical).digest('hex')!==doc.sha256)throw Error('DOCUMENT_INTEGRITY');
 const payload=doc.document?.sourcePayload as Record<string,unknown>|null,version=doc.kind==='contract_confirmation'&&payload?.version===2?'contract-v2':'document-v1';
 const identity={siteId,documentId,snapshotSha:doc.sha256,renderer:version} as const;
 const repository=createDocumentArchiveRepositoryV1(db,actorId,identity);
 if(mode==='verified')return loadVerifiedOriginalPdfV1(identity,repository,store);
 return archiveOriginalPdfV1(identity,repository,store,()=>version==='contract-v2'?renderContractPdfV2(doc):renderDocumentPdfV1(doc));
}
