import {ledgerPreviewEnabled} from './config';
import {readStage5BackupFixture} from './stage5-backup-reader';
import {HttpObjects} from '@/lib/media/http-objects';
import {isolatedEditingMediaEnabled} from '@/lib/media/isolated-editor-service';
import {isolatedRestoreSite} from '@/lib/media/product-backup-storage';
import {encryptedDocumentBackupV1} from '@/lib/service-ledger/document-backup-v1';
import {documentArchivePreviewEnabled,HttpDocumentObjectsV1,HttpStage5BackupObjects} from '@/lib/service-ledger/http-document-objects-v1';
import type {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {planStage5Backup,saveStage5BackupGeneration} from '@/lib/service-ledger/stage5-backup-manifest';

type BackupDb=Awaited<ReturnType<typeof requireFreshLedgerOwner>>['db'];
const fixture='synthetic-stripe-notice-qa-20261207';

export function stage5BackupEnabled(){
 const dedicatedQa=ledgerPreviewEnabled()&&
  process.env.VERCEL_PROJECT_ID==='prj_0gYnSB9xPMExdtPuthfykVE95GF3'&&
  process.env.SALES_DOCUMENT_ORIGINALS_ENABLED==='true'&&
  process.env.SALES_DOCUMENT_ORIGINALS_BRANCH==='verify/integrated-service-20261206';
 return process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
  process.env.SALES_STAGE5_BACKUP_ENABLED==='true'&&process.env.SALES_DOCUMENT_BACKUP_ENABLED==='true'&&
  (dedicatedQa||(documentArchivePreviewEnabled(fixture)&&isolatedEditingMediaEnabled(isolatedRestoreSite)));
}

export async function captureStage5Backup(db:BackupDb,actorId:string,generation:string){
 if(!stage5BackupEnabled())throw Error('BACKUP_SCOPE');
  const daily=/^qa-daily-v2-20\d{2}-\d{2}-\d{2}$/.test(generation);
  const documentsOrigin=process.env.SALES_DOCUMENT_ORIGINALS_ORIGIN??'';
  const originalKey=process.env[daily?'SALES_STAGE5_DAILY_DOCUMENT_READER_SECRET':'SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET']??'';
  const backupKey=process.env[daily?'SALES_STAGE5_DAILY_STORAGE_SECRET':'SALES_DOCUMENT_BACKUP_CONTROL_SECRET']??'';
  if(!/^https:\/\/sakupage-documents-stage3-qa\.[a-z0-9-]+\.workers\.dev$/.test(documentsOrigin)||originalKey===backupKey)throw Error('BACKUP_SCOPE');
  const mediaOrigin=process.env.NEXT_PUBLIC_MEDIA_ORIGIN??'';
  if(!/^https:\/\/sakupage-media-editor-qa\.[a-z0-9-]+\.workers\.dev$/.test(mediaOrigin))throw Error('BACKUP_SCOPE');
  const documents=new HttpDocumentObjectsV1(documentsOrigin,originalKey);
  const images=new HttpObjects(mediaOrigin,process.env[daily?'SALES_STAGE5_DAILY_MEDIA_READER_SECRET':'MEDIA_EDITOR_CONTROL_SECRET']??'');
  const encryptionKey=process.env[daily?'SALES_STAGE5_DAILY_ENCRYPTION_KEY':'SALES_DOCUMENT_BACKUP_ENCRYPTION_KEY']??'';
  const backup=encryptedDocumentBackupV1(new HttpStage5BackupObjects(documentsOrigin,backupKey),encryptionKey);
  const captureArgs={p_actor:actorId,p_generation:generation};
  const previous=await db.rpc('sales_stage5_backup_capture_readonly_v1',captureArgs);
  if(previous.error)throw Error('BACKUP_CAPTURE');
  let snapshot=previous.data;
  if(!snapshot){
   const incoming=await readStage5BackupFixture(process.env.SALES_STAGE5_BACKUP_READER_URL??'');
   const saved=await db.rpc('sales_stage5_backup_capture_readonly_v1',{...captureArgs,p_snapshot:incoming});
   if(saved.error||!saved.data)throw Error('BACKUP_CAPTURE');
   snapshot=saved.data;
  }
  const plan=planStage5Backup(generation,snapshot);
  const result=await saveStage5BackupGeneration(plan,(entry,key)=>{
   if(entry.kind==='image')return images.get(key);
   if(entry.kind==='financial_document')return documents.get(key);
   throw Error('BACKUP_SOURCE_SCOPE');
  },backup);
 const receipt=await db.rpc('sales_stage5_backup_receipt_v1',{
  p_actor:actorId,p_generation:generation,p_sha256:result.manifestSha256,
  p_object_count:result.verifiedCount+1,p_ciphertext_bytes:result.ciphertextBytes,
 });
 if(receipt.error||receipt.data!==true)throw Error('BACKUP_RECEIPT_UNCONFIRMED');
 return result;
}
