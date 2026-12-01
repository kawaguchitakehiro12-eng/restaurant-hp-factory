import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {CustomerAccessError} from '@/lib/customer/server';
import {renderDocumentPdfV1,type DocumentRecord} from '@/lib/service-ledger/document-pdf-v1';
import {renderContractPdfV2} from '@/lib/service-ledger/contract-pdf-v2';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(_request:Request,{params}:{params:Promise<{siteId:string;id:string}>}){
 if(!ledgerPreviewEnabled())return Response.json({error:'未有効です。'},{status:503,headers});
 try{const {siteId,id}=await params;if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))return Response.json({error:'証憑を確認してください。'},{status:400,headers});
  const {user,db}=await requireLedgerHpAccess(siteId),{data,error}=await db.rpc('sales_document_get_v3',{p_actor:user.id,p_site:siteId,p_document:id});
  if(error)throw new CustomerAccessError(error.code==='42501'?403:503);
  const record=data as DocumentRecord,source=record.document?.sourcePayload as Record<string,unknown>|undefined;
  const bytes=await (record.kind==='contract_confirmation'&&source?.version===2?renderContractPdfV2(record):renderDocumentPdfV1(record));return new Response(new Uint8Array(bytes),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="sakupage-'+id+'.pdf"'}});
 }catch(e){return Response.json({error:'証憑を取得できません。権限と記録の整合性を確認してください。'},{status:e instanceof CustomerAccessError?e.status:503,headers});}
}
