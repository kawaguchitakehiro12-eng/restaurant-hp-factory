import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {documentArchivePreviewEnabled} from '@/lib/service-ledger/http-document-objects-v1';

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
