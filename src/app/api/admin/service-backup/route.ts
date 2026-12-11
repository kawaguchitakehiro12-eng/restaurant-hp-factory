import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {HttpObjects} from '@/lib/media/http-objects';
import {isolatedEditingMediaEnabled} from '@/lib/media/isolated-editor-service';
import {isolatedRestoreSite} from '@/lib/media/product-backup-storage';
import {encryptedDocumentBackupV1} from '@/lib/service-ledger/document-backup-v1';
import {documentArchivePreviewEnabled,HttpDocumentObjectsV1,HttpStage5BackupObjects} from '@/lib/service-ledger/http-document-objects-v1';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {planStage5Backup,saveStage5BackupGeneration} from '@/lib/service-ledger/stage5-backup-manifest';

const fixture='synthetic-stripe-notice-qa-20261207';
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 if(process.env.VERCEL_GIT_COMMIT_REF!=='verify/integrated-service-20261206'||
  process.env.SALES_STAGE5_BACKUP_ENABLED!=='true'||process.env.SALES_DOCUMENT_BACKUP_ENABLED!=='true'||
  !documentArchivePreviewEnabled(fixture)||!isolatedEditingMediaEnabled(isolatedRestoreSite))return reply({state:'disabled'},503);
 try{
  const {generation,...extra}=await readOperatorJson(request,160);
  if(Object.keys(extra).length||typeof generation!=='string'||!/^qa-[a-z0-9-]{1,64}$/.test(generation))return reply({state:'invalid'},400);
  const {db,user}=await requireFreshLedgerOwner();
  const documentsOrigin=process.env.SALES_DOCUMENT_ORIGINALS_ORIGIN??'';
  const originalKey=process.env.SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET??'';
  const backupKey=process.env.SALES_DOCUMENT_BACKUP_CONTROL_SECRET??'';
  if(!/^https:\/\/sakupage-documents-stage3-qa\.[a-z0-9-]+\.workers\.dev$/.test(documentsOrigin)||originalKey===backupKey)return reply({state:'disabled'},503);
  const mediaOrigin=process.env.NEXT_PUBLIC_MEDIA_ORIGIN??'';
  if(!/^https:\/\/sakupage-media-editor-qa\.[a-z0-9-]+\.workers\.dev$/.test(mediaOrigin))return reply({state:'disabled'},503);
  const documents=new HttpDocumentObjectsV1(documentsOrigin,originalKey);
  const images=new HttpObjects(mediaOrigin,process.env.MEDIA_EDITOR_CONTROL_SECRET??'');
  const backup=encryptedDocumentBackupV1(new HttpStage5BackupObjects(documentsOrigin,backupKey),process.env.SALES_DOCUMENT_BACKUP_ENCRYPTION_KEY??'');
  const {data,error}=await db.rpc('sales_stage5_backup_capture_v1',{p_actor:user.id,p_generation:generation});
  if(error||!data)return reply({state:'unconfirmed'},503);
  const plan=planStage5Backup(generation,data);
  const result=await saveStage5BackupGeneration(plan,(entry,key)=>{
   if(entry.kind==='image')return images.get(key);
   if(entry.kind==='financial_document')return documents.get(key);
   throw Error('BACKUP_SOURCE_SCOPE');
  },backup);
  return reply({state:'verified',testOnly:true,...result});
 }catch(error){
  return reply({state:'unconfirmed'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);
 }
}
