import {captureStage5Backup,stage5BackupEnabled} from '@/lib/service-ledger/stage5-backup-server';
import {isStage6ScenarioSite,stage6ScenarioSite} from '@/lib/service-ledger/config';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {backupVerifiedDocumentPageV1,encryptedDocumentBackupV1} from '@/lib/service-ledger/document-backup-v1';
import {documentArchivePreviewEnabled,HttpDocumentBackupObjectsV1,HttpDocumentObjectsV1} from '@/lib/service-ledger/http-document-objects-v1';
import {verifySchedulerSignatureV1} from '@/lib/service-ledger/scheduler-v1';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 if(isStage6ScenarioSite(stage6ScenarioSite))return reply({state:'disabled'},503);
 const site=process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'?'synthetic-stripe-notice-qa-20261207':undefined;
 const stage5=Boolean(site)&&stage5BackupEnabled();
 if((!stage5&&!documentArchivePreviewEnabled(site??'synthetic-backup'))||
  process.env.SALES_DOCUMENT_BACKUP_ENABLED!=='true'||process.env.SALES_DOCUMENT_BACKUP_JOBS_ENABLED!=='true'){
  return reply({state:'disabled'},503);
 }
 try{
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')??''))return reply({state:'invalid'},400);
  const reader=request.body?.getReader();
  if(!reader)return reply({state:'invalid'},400);
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,body='';
  try{
   while(true){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>128){await reader.cancel();return reply({state:'invalid'},400);}
    body+=decoder.decode(value,{stream:true});
   }
   body+=decoder.decode();
  }finally{reader.releaseLock();}
  if(!verifySchedulerSignatureV1(body,request.headers.get('x-sakupage-time'),request.headers.get('x-sakupage-signature'),
   process.env.SALES_DOCUMENT_BACKUP_JOBS_KEY,Date.now(),'document-backup'))return reply({state:'unauthorized'},401);
  let input:unknown;
  try{input=JSON.parse(body);}catch{return reply({state:'invalid'},400);}
  if(!input||typeof input!=='object'||Object.keys(input).length!==1)return reply({state:'invalid'},400);
  const scheduled='scheduled' in input&&input.scheduled===true;
  let after:string|null=null;
  if(!scheduled){
   if(!('after' in input)||(input.after!==null&&!supportUuid(input.after)))return reply({state:'invalid'},400);
   after=input.after;
  }
  const owner=process.env.SALES_DOCUMENT_ARCHIVE_OWNER_ID;
  const origin=process.env.SALES_DOCUMENT_ORIGINALS_ORIGIN??'';
  const originalSecret=process.env.SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET??'';
  const backupSecret=process.env.SALES_DOCUMENT_BACKUP_CONTROL_SECRET??'';
  if(!supportUuid(owner)||(!stage5&&originalSecret===backupSecret))return reply({state:'disabled'},503);
  if(stage5){
   if(!scheduled)return reply({state:'invalid'},400);
   const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date());
   const result=await captureStage5Backup(createAdminDbClient(),owner,'qa-daily-v2-'+day);
   return reply({...result,nextAfter:null,testOnly:true});
  }
  const originals=new HttpDocumentObjectsV1(origin,originalSecret);
  const backup=encryptedDocumentBackupV1(new HttpDocumentBackupObjectsV1(origin,backupSecret),process.env.SALES_DOCUMENT_BACKUP_ENCRYPTION_KEY??'');
  const db=createAdminDbClient();
  let revision:number|null=null;
  const table=site?'sales_document_backup_stage5_cursor_v1':'sales_document_backup_cursor_v1';
  if(scheduled){
   const {data,error}=await db.from(table).select('after_document,revision').eq('id',true).single();
   if(error||!data||!Number.isSafeInteger(data.revision)||data.revision<0||
    (data.after_document!==null&&!supportUuid(data.after_document)))return reply({state:'unconfirmed'},503);
   revision=data.revision;
   after=data.after_document;
  }
  const {entries,nextAfter}=await backupVerifiedDocumentPageV1(db,owner,after,originals,backup,site);
  if(revision!==null){
   const {data,error}=await db.from(table)
    .update({after_document:nextAfter,revision:revision+1,updated_at:new Date().toISOString()})
    .eq('id',true).eq('revision',revision).select('revision,after_document').maybeSingle();
   if(error||data?.revision!==revision+1||data.after_document!==nextAfter)return reply({state:'unconfirmed'},503);
  }
  return reply({verifiedCount:entries.length,nextAfter,testOnly:true});
 }catch{return reply({state:'unconfirmed'},503);}
}
