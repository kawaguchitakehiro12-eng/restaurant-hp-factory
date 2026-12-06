import {verifySchedulerSignatureV1} from '@/lib/service-ledger/scheduler-v1';
import {documentArchivePreviewEnabled,HttpDocumentObjectsV1} from '@/lib/service-ledger/http-document-objects-v1';
import {runDocumentArchiveJobsV1} from '@/lib/service-ledger/document-archive-jobs-v1';
import {readOriginalLedgerPdfV1} from '@/lib/service-ledger/original-document-v1';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {createAdminDbClient} from '@/lib/supabase/admin';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(!documentArchivePreviewEnabled('synthetic-archive-jobs')||process.env.SALES_DOCUMENT_ARCHIVE_JOBS_ENABLED!=='true')return reply({state:'disabled'},503);
 if(request.body||!verifySchedulerSignatureV1('',request.headers.get('x-sakupage-time'),request.headers.get('x-sakupage-signature'),
  process.env.SALES_DOCUMENT_ARCHIVE_JOBS_KEY,Date.now(),'document-archive'))return reply({state:'unauthorized'},401);
 try{
  const owner=process.env.SALES_DOCUMENT_ARCHIVE_OWNER_ID;
  if(!supportUuid(owner))return reply({state:'disabled'},503);
  const db=createAdminDbClient(),store=new HttpDocumentObjectsV1(process.env.SALES_DOCUMENT_ORIGINALS_ORIGIN??'',process.env.SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET??'');
  const data=await runDocumentArchiveJobsV1(db,owner,({siteId,documentId})=>readOriginalLedgerPdfV1(db,owner,siteId,documentId,store));
  return reply({data,testOnly:true},data.unknown?503:200);
 }catch{return reply({state:'unknown'},503);}
}
