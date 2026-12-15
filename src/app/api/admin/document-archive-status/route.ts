import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {documentArchivePreviewEnabled,HttpDocumentObjectsV1} from '@/lib/service-ledger/http-document-objects-v1';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {runDocumentArchiveJobsV1} from '@/lib/service-ledger/document-archive-jobs-v1';
import {readOriginalLedgerPdfV1} from '@/lib/service-ledger/original-document-v1';
import {isStage6ScenarioSite,stage6ScenarioSite} from '@/lib/service-ledger/config';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(){
 if(!documentArchivePreviewEnabled('synthetic-archive-jobs'))return reply({state:'disabled'},503);
 try{
  const {user,db}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_document_archive_status_v1',{p_actor:user.id});
  if(error||!data||![data.retry,data.review].every(value=>Number.isSafeInteger(value)&&value>=0))return reply({state:'unknown'},503);
  return reply({data});
 }catch(error){return reply({state:'unknown'},error instanceof CustomerAccessError?error.status:503);}
}

/** Runs the existing issuance queue once for the stage-three fixture under owner MFA. */
export async function POST(request:Request){
 const siteId=isStage6ScenarioSite(stage6ScenarioSite)?stage6ScenarioSite:'synthetic-stripe-notice-qa-20261207';
 if(process.env.VERCEL_GIT_COMMIT_REF!=='verify/integrated-service-20261206'||
  process.env.SAKUPAGE_INTEGRATED_STAGE!=='editor-media-stripe'||!documentArchivePreviewEnabled(siteId)){
  return reply({state:'disabled'},503);
 }
 try{
  const input=await readOperatorJson(request,32);
  if(Object.keys(input).length!==0)throw new OperatorInputError('原本保存の実行条件を確認してください。');
  const {user,db}=await requireFreshLedgerOwner();
  const store=new HttpDocumentObjectsV1(process.env.SALES_DOCUMENT_ORIGINALS_ORIGIN??'',process.env.SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET??'');
  const data=await runDocumentArchiveJobsV1(db,user.id,job=>readOriginalLedgerPdfV1(db,user.id,job.siteId,job.documentId,store),siteId);
  return reply({data,testOnly:true},data.unknown?503:200);
 }catch(error){return reply({state:'unknown'},error instanceof CustomerAccessError||error instanceof OperatorInputError?error.status:503);}
}
