import 'server-only';
import {signControl} from '@/lib/media/control-auth';
import {isStage6ScenarioSite,ledgerPreviewEnabled} from './config';
import {documentBackupObjectLimit,documentObjectBytes,documentObjectKey,documentObjectLimit,stage5BackupObjectKey} from './document-object-wire';
import type {PrivateDocumentStoreV1} from './document-archive-v1';

export function documentArchivePreviewEnabled(site:string,env:NodeJS.ProcessEnv=process.env){
 if(env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
  (env.SAKUPAGE_INTEGRATED_STAGE!=='editor-media-stripe'||
   (site!=='synthetic-stripe-notice-qa-20261207'&&!isStage6ScenarioSite(site,env))))return false;
 return ledgerPreviewEnabled(env)&&env.SALES_DOCUMENT_ORIGINALS_ENABLED==='true'&&/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(site)&&
  /^verify\/[a-z0-9-]+$/.test(env.SALES_DOCUMENT_ORIGINALS_BRANCH??'')&&
  env.VERCEL_GIT_COMMIT_REF===env.SALES_DOCUMENT_ORIGINALS_BRANCH;
}

class SignedDocumentObjectsV1{
 constructor(private origin:string,private secret:string,private transport:typeof fetch,private prefix:string,private contentType:string,private limit:number,private acceptsKey=(key:string)=>documentObjectKey.test(key)){
  const parsed=new URL(origin);
  if(parsed.protocol!=='https:'||parsed.origin!==origin||secret.length<32)throw Error('DOCUMENT_STORE_CONFIG');
 }
 private async request(method:'GET'|'PUT',key:string,bytes:Uint8Array=new Uint8Array()){
  if(!this.acceptsKey(key)||bytes.length>this.limit)throw Error('DOCUMENT_OBJECT_KEY');
  const path=this.prefix+key,time=String(Date.now());
  return this.transport(this.origin+path,{method,headers:{
   'x-media-time':time,'x-media-signature':await signControl(method,path,time,bytes,this.secret),
   ...(method==='PUT'?{'Content-Type':this.contentType}:{}),
  },body:method==='PUT'?new Uint8Array(bytes).buffer:undefined,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 }
 async get(key:string){
  const response=await this.request('GET',key);
  if(response.status===404)return null;
  if(!response.ok||response.headers.get('content-type')!==this.contentType)throw Error('DOCUMENT_STORE_READ');
  return documentObjectBytes(response,this.limit);
 }
 async putIfAbsent(key:string,bytes:Uint8Array){
  const response=await this.request('PUT',key,bytes);
  if(response.status===409)return false;
  if(response.status!==201)throw Error('DOCUMENT_STORE_WRITE');
  return true;
 }
}
export class HttpDocumentObjectsV1 extends SignedDocumentObjectsV1 implements PrivateDocumentStoreV1{
 readonly kind='private-documents' as const;
 constructor(origin:string,secret:string,transport:typeof fetch=fetch){
  super(origin,secret,transport,'/internal/','application/pdf',documentObjectLimit);
 }
}
export class HttpDocumentBackupObjectsV1 extends SignedDocumentObjectsV1{
 readonly kind='private-backup-ciphertext' as const;
 constructor(origin:string,secret:string,transport:typeof fetch=fetch){
  super(origin,secret,transport,'/internal/backup/','application/octet-stream',documentBackupObjectLimit);
 }
}

export class HttpStage5BackupObjects extends SignedDocumentObjectsV1{
 readonly kind='private-backup-ciphertext' as const;
 constructor(origin:string,secret:string,transport:typeof fetch=fetch){
  super(origin,secret,transport,'/internal/stage5-backup/','application/octet-stream',documentBackupObjectLimit,stage5BackupObjectKey);
 }
}
