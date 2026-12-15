import {verifyControl} from '../../src/lib/media/control-auth';
import {documentBackupObjectLimit,documentObjectBytes,documentObjectKey,stage5BackupObjectKey} from '../../src/lib/service-ledger/document-object-wire';
import {PrivateDocumentObjectsV1} from '../../src/lib/service-ledger/private-document-objects-v1';

type Bucket=ConstructorParameters<typeof PrivateDocumentObjectsV1>[0];
type Env={DOCUMENTS:Bucket;DOCUMENT_BACKUPS?:Bucket;DOCUMENTS_DEPLOYMENT_APPROVED?:string;DOCUMENTS_CONTROL_SECRET?:string;
 DOCUMENT_BACKUPS_APPROVED?:string; STAGE5_BACKUP_APPROVED?:string;DOCUMENT_BACKUPS_CONTROL_SECRET?:string;
 STAGE5_DOCUMENT_READER_SECRET?:string;STAGE5_DAILY_STORAGE_SECRET?:string};
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const stop=(status:number)=>new Response(null,{status,headers});
const fixtureDocumentSites=['synthetic-hp-customer-qa-20261206','synthetic-stripe-notice-qa-20261207'];
async function digest(bytes:Uint8Array){
 const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes).buffer);
 return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
const worker={async fetch(request:Request,env:Env){
 if(env.DOCUMENTS_DEPLOYMENT_APPROVED!=='approved-separately'||!env.DOCUMENTS||!env.DOCUMENTS_CONTROL_SECRET)return stop(503);
 const path=new URL(request.url).pathname;
 if(path.startsWith('/internal/stage5-backup/'))return backup(request,path.slice('/internal/stage5-backup/'.length),env,true);
 if(path.startsWith('/internal/backup/'))return backup(request,path.slice('/internal/backup/'.length),env);
 if(!path.startsWith('/internal/')||!documentObjectKey.test(path.slice(10)))return stop(404);
 if(request.method!=='GET'&&request.method!=='PUT')return stop(405);
 const key=path.slice(10),expected=key.slice(-68,-4);
 try{
  const bytes=await documentObjectBytes(request);
  const originalAccess=await verifyControl(request,bytes,env.DOCUMENTS_CONTROL_SECRET);
  if(!originalAccess){
   const reader=env.STAGE5_DOCUMENT_READER_SECRET;
   if(request.method!=='GET'||!reader||reader.length<32||reader===env.DOCUMENT_BACKUPS_CONTROL_SECRET||
    reader===env.STAGE5_DAILY_STORAGE_SECRET||env.STAGE5_BACKUP_APPROVED!=='approved-separately'||
    !await verifyControl(request,bytes,reader))return stop(403);
   const prefixes=await Promise.all(fixtureDocumentSites.map(site=>digest(new TextEncoder().encode(site))));
   if(!prefixes.includes(key.split('/')[1]))return stop(403);
  }
  const store=new PrivateDocumentObjectsV1(env.DOCUMENTS,{visibility:'private',purpose:'financial-documents'});
  if(request.method==='PUT'){
   if(bytes.length<10||await digest(bytes)!==expected||new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')return stop(400);
   return stop(await store.putIfAbsent(key,bytes)?201:409);
  }
  const saved=await store.get(key);
  if(!saved)return stop(404);
  if(await digest(saved)!==expected)return stop(503);
  return new Response(new Uint8Array(saved).buffer,{headers:{...headers,'Content-Type':'application/pdf'}});
 }catch{return stop(503);}
}};

async function backup(request:Request,key:string,env:Env,generation=false){
 const store=env.DOCUMENT_BACKUPS,secret=env.DOCUMENT_BACKUPS_CONTROL_SECRET;
 if(!store||store===env.DOCUMENTS||!secret||secret===env.DOCUMENTS_CONTROL_SECRET||
  env.DOCUMENT_BACKUPS_APPROVED!=='approved-separately'||(generation&&env.STAGE5_BACKUP_APPROVED!=='approved-separately'))return stop(503);
 if(!(generation?stage5BackupObjectKey(key):documentObjectKey.test(key)))return stop(404);
 if(request.method!=='GET'&&request.method!=='PUT')return stop(405);
 try{
  const bytes=await documentObjectBytes(request,documentBackupObjectLimit);
  const daily=env.STAGE5_DAILY_STORAGE_SECRET;
  const legacyAccess=await verifyControl(request,bytes,secret);
  if(!legacyAccess&&!(generation&&/^generations\/qa-daily-v2-20\d{2}-\d{2}-\d{2}\//.test(key)&&
   daily&&daily.length>=32&&daily!==env.DOCUMENTS_CONTROL_SECRET&&daily!==env.STAGE5_DOCUMENT_READER_SECRET&&
   await verifyControl(request,bytes,daily)))return stop(403);
  const objectKey=generation?'stage5-ciphertext/'+key+'.bin':key.replace(/\.pdf$/,'.bin');
  if(request.method==='PUT'){
   if(bytes.length<38||request.headers.get('content-type')!=='application/octet-stream')return stop(400);
   return stop(await store.put(objectKey,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/octet-stream'}})?201:409);
  }
  const saved=await store.get(objectKey);
  if(!saved)return stop(404);
  if(saved.size<38||saved.size>documentBackupObjectLimit)return stop(503);
  const contents=await saved.arrayBuffer();
  if(contents.byteLength!==saved.size)return stop(503);
  return new Response(contents,{headers:{...headers,'Content-Type':'application/octet-stream'}});
 }catch{return stop(503);}
}
export default worker;
