import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {CustomerAccessError} from '@/lib/customer/server';
import {documentArchivePreviewEnabled} from '@/lib/service-ledger/http-document-objects-v1';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request,{params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled())return Response.json({error:'証憑一覧は未有効です。'},{status:503,headers});
 try{const {siteId}=await params,{user,db}=await requireLedgerHpAccess(siteId),search=new URL(request.url).searchParams;
  if([...search.keys()].some(k=>!['limit','before','id'].includes(k)))return Response.json({error:'取得条件を確認してください。'},{status:400,headers});
  const limit=Number(search.get('limit')??20),before=search.get('before'),id=search.get('id');
  if(!Number.isInteger(limit)||limit<1||limit>50||Boolean(before)!==Boolean(id)||before&&(!Number.isFinite(Date.parse(before))||!/^\d{4}-\d{2}-\d{2}T/.test(before))||id&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))return Response.json({error:'取得条件を確認してください。'},{status:400,headers});
  const {data,error}=await db.rpc('sales_document_list_v3',{p_actor:user.id,p_site:siteId,p_limit:limit,p_before:before,p_before_id:id});
  if(error)throw new CustomerAccessError(error.code==='42501'?403:503);return Response.json({data,originals:documentArchivePreviewEnabled(siteId)},{headers});
 }catch(error){return Response.json({error:'証憑一覧を取得できません。'},{status:error instanceof CustomerAccessError?error.status:503,headers});}
}
