import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {backupVerifiedDocumentPageV1,encryptedDocumentBackupV1} from '@/lib/service-ledger/document-backup-v1';
import {documentArchivePreviewEnabled,HttpDocumentBackupObjectsV1,HttpDocumentObjectsV1} from '@/lib/service-ledger/http-document-objects-v1';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 const site=process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'?'synthetic-stripe-notice-qa-20261207':undefined;
 if(!documentArchivePreviewEnabled(site??'synthetic-backup')||process.env.SALES_DOCUMENT_BACKUP_ENABLED!=='true')return reply({state:'disabled'},503);
 try{
  const {after,...extra}=await readOperatorJson(request,500);
  if(Object.keys(extra).length||!(after===null||supportUuid(after)))return reply({state:'invalid'},400);
  const {user,db}=await requireFreshLedgerOwner();
  const origin=process.env.SALES_DOCUMENT_ORIGINALS_ORIGIN??'',originalSecret=process.env.SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET??'';
  const backupSecret=process.env.SALES_DOCUMENT_BACKUP_CONTROL_SECRET??'';
  if(originalSecret===backupSecret)return reply({state:'disabled'},503);
  const originals=new HttpDocumentObjectsV1(origin,originalSecret);
  const backup=encryptedDocumentBackupV1(new HttpDocumentBackupObjectsV1(origin,backupSecret),process.env.SALES_DOCUMENT_BACKUP_ENCRYPTION_KEY??'');
  const {entries,nextAfter}=await backupVerifiedDocumentPageV1(db,user.id,after,originals,backup,site);
  return reply({verifiedCount:entries.length,nextAfter,testOnly:true});
 }catch(error){return reply({state:'unconfirmed'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);}
}
