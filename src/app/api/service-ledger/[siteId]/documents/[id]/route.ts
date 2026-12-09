import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {isStripeApplicationFixture} from '@/lib/service-ledger/stripe-sandbox-config';
import {CustomerAccessError} from '@/lib/customer/server';
import {renderDocumentPdfV1,type DocumentRecord} from '@/lib/service-ledger/document-pdf-v1';
import {renderContractPdfV2} from '@/lib/service-ledger/contract-pdf-v2';
import {documentArchivePreviewEnabled,HttpDocumentObjectsV1} from '@/lib/service-ledger/http-document-objects-v1';
import {readOriginalLedgerPdfV1} from '@/lib/service-ledger/original-document-v1';
import {checkOperatorMutation,OperatorInputError} from '@/lib/api/operator-input';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
type Context={params:Promise<{siteId:string;id:string}>};
const pdf=(bytes:Uint8Array,id:string)=>new Response(new Uint8Array(bytes).buffer,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="sakupage-'+id+'.pdf"'}});
async function document(request:Request,{params}:Context,mode:'archive'|'verified'){
 if(!ledgerPreviewEnabled())return Response.json({error:'未有効です。'},{status:503,headers});
 try{const {siteId,id:rawId}=await params;if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(rawId))return Response.json({error:'証憑を確認してください。'},{status:400,headers});
  const id=rawId.toLowerCase();
  const original=documentArchivePreviewEnabled(siteId);
  if(mode==='archive'){
   if(!original)return Response.json({error:'原本保管は未有効です。'},{status:503,headers});
   checkOperatorMutation(request);
   if(request.body)throw new OperatorInputError('証憑の取得条件を確認してください。');
  }
  const {user,db}=await requireLedgerHpAccess(siteId);
  if(!original&&process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
   process.env.SAKUPAGE_INTEGRATED_STAGE==='editor-media-stripe'&&isStripeApplicationFixture(siteId)){
   return Response.json({error:'契約確認書の原本保管を確認できません。時間をおいてご確認ください。'},{status:503,headers});
  }
  if(original){
   const store=new HttpDocumentObjectsV1(process.env.SALES_DOCUMENT_ORIGINALS_ORIGIN??'',process.env.SALES_DOCUMENT_ORIGINALS_CONTROL_SECRET??'');
   return pdf(await readOriginalLedgerPdfV1(db,user.id,siteId,id,store,mode),id);
  }
  const {data,error}=await db.rpc('sales_document_get_v3',{p_actor:user.id,p_site:siteId,p_document:id});
  if(error)throw new CustomerAccessError(error.code==='42501'?403:503);
  const record=data as (DocumentRecord&{site_id:string})|null;
  if(record?.id!==id||record.site_id!==siteId)throw Error('DOCUMENT_INTEGRITY');
  const source=record.document?.sourcePayload as Record<string,unknown>|undefined;
  return pdf(await (record.kind==='contract_confirmation'&&source?.version===2?renderContractPdfV2(record):renderDocumentPdfV1(record)),id);
 }catch(e){
  const status=e instanceof CustomerAccessError||e instanceof OperatorInputError?e.status:
   e instanceof Error&&e.message==='DOCUMENT_ACCESS_DENIED'?403:e instanceof Error&&e.message==='DOCUMENT_ORIGINAL_PENDING'?409:503;
  return Response.json({error:'証憑を取得できません。権限と記録の整合性を確認してください。'},{status,headers});
 }
}
export const GET=(request:Request,context:Context)=>document(request,context,'verified');
export const POST=(request:Request,context:Context)=>document(request,context,'archive');
