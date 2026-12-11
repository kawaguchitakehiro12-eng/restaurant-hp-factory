import 'server-only';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {originalPdfKeyV1,type DocumentFileV1,type PrivateDocumentStoreV1} from './document-archive-v1';
import type {RestoreEntryV1} from './backup-policy-v1';
import {supportUuid} from './support-v1';

type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};
type BackupObjectMethods={
 get(key:string):Promise<Uint8Array|null>;
 putIfAbsent(key:string,bytes:Uint8Array):Promise<boolean>;
};
type EncryptedBackupObjects=BackupObjectMethods&{kind:'encrypted-document-backup'};
export function encryptedDocumentBackupV1(objects:BackupObjectMethods&{kind:'private-backup-ciphertext'},keyHex:string):EncryptedBackupObjects{
 if(objects.kind!=='private-backup-ciphertext'||!/^[a-f0-9]{64}$/.test(keyHex))throw Error('DOCUMENT_BACKUP_CONFIG');
 const key=Buffer.from(keyHex,'hex');
 return {
  kind:'encrypted-document-backup',
  async get(path){
   const value=await objects.get(path);
   if(!value)return null;
   if(value.length<29||value.length>10_000_028)throw Error('DOCUMENT_BACKUP_CIPHERTEXT');
   const bytes=Buffer.from(value),cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
   cipher.setAAD(Buffer.from(path));
   cipher.setAuthTag(bytes.subarray(12,28));
   return new Uint8Array(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]));
  },
  async putIfAbsent(path,bytes){
   if(bytes.length<10||bytes.length>10_000_000)throw Error('DOCUMENT_BACKUP_SIZE');
   const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
   cipher.setAAD(Buffer.from(path));
   const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);
   return objects.putIfAbsent(path,Buffer.concat([iv,cipher.getAuthTag(),encrypted]));
  },
 };
}
export async function backupVerifiedDocumentPageV1(db:Db,actorId:string,after:string|null,originals:PrivateDocumentStoreV1,backup:EncryptedBackupObjects,siteId?:string){
 if(!supportUuid(actorId)||(after!==null&&!supportUuid(after)))throw Error('DOCUMENT_BACKUP_CURSOR');
 const {data,error}=await db.rpc(siteId?'sales_document_backup_page_stage5_v1':'sales_document_backup_page_v1',
  {p_actor:actorId,p_after:after,...(siteId?{p_site:siteId}:{})});
 if(error||!Array.isArray(data)||data.length>16||data.some(file=>!file||!supportUuid(file.document_id)||
  typeof file.site_id!=='string'||!/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(file.site_id)||(siteId!==undefined&&file.site_id!==siteId)))throw Error('DOCUMENT_BACKUP_PAGE');
 const entries=await copyVerifiedDocumentBackupV1(data,originals,backup);
 return {entries,nextAfter:data.length===16?data[15].document_id:null};
}

/** Copy verified originals to an independently supplied private backup store. */
export async function copyVerifiedDocumentBackupV1(files:readonly DocumentFileV1[],originals:PrivateDocumentStoreV1,backup:EncryptedBackupObjects){
 if(originals.kind!=='private-documents'||backup.kind!=='encrypted-document-backup'||files.length>16)throw Error('DOCUMENT_BACKUP_SCOPE');
 const entries:RestoreEntryV1[]=[];
 const keys=new Set<string>();
 for(const file of files){
  const key=originalPdfKeyV1({siteId:file.site_id,documentId:file.document_id,snapshotSha:file.snapshot_sha,renderer:file.renderer},file.pdf_sha);
  if(file.state!=='verified'||file.object_key!==key||!Number.isSafeInteger(file.byte_size)||file.byte_size<10||file.byte_size>10_000_000||keys.has(key))throw Error('DOCUMENT_BACKUP_METADATA');
  keys.add(key);
  const check=(bytes:Uint8Array|null)=>bytes?.length===file.byte_size&&createHash('sha256').update(bytes).digest('hex')===file.pdf_sha;
  const bytes=await originals.get(key);
  if(!bytes||!check(bytes))throw Error('DOCUMENT_BACKUP_SOURCE');
  let stored=await backup.get(key);
  if(!stored){await backup.putIfAbsent(key,bytes);stored=await backup.get(key);}
  if(!check(stored))throw Error('DOCUMENT_BACKUP_READBACK');
  entries.push({hpId:file.site_id,kind:'financial_document',key,sha256:file.pdf_sha});
 }
 return entries;
}
