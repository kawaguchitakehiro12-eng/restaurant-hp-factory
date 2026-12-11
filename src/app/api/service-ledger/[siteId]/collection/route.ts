import {CustomerAccessError} from '@/lib/customer/server';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {civilDate} from '@/lib/operations/model';
import {arrearsOperationsPreviewEnabled,collectionPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

type Context={params:Promise<{siteId:string}>};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
function failure(error:unknown){
 return reply({error:'回収記録を確認してください。'},error instanceof CustomerAccessError||error instanceof OperatorInputError?error.status:503);
}
export async function GET(request:Request,{params}:Context){
 const {siteId}=await params;
 if(!collectionPreviewEnabled(siteId))return reply({error:'回収履歴は準備中です。'},503);
 try{
  const search=new URL(request.url).searchParams,before=search.get('before');
  if(search.size>(before===null?0:1))return reply({error:'取得条件を確認してください。'},400);
  if(before!==null){try{civilDate(before);}catch{return reply({error:'取得条件を確認してください。'},400);}}
  const {user,db,role}=await requireLedgerHpAccess(siteId);
  if(role==='customer')throw new CustomerAccessError(403);
  const {data,error}=await db.rpc('sales_collection_view_v1',{p_actor:user.id,p_site:siteId,p_before:before});
  if(error||!data||!Array.isArray(data.items))return reply({error:'回収履歴を取得できません。'},error?.code==='42501'?403:503);
  return reply({data});
 }catch(error){return failure(error);}
}
export async function POST(request:Request,{params}:Context){
 const {siteId}=await params;
 if(!arrearsOperationsPreviewEnabled(siteId))return reply({error:'回収状況の更新は準備中です。'},503);
 try{
  const {invoiceId,requestId,lastEventId,step,promisedOn,note,...extra}=await readOperatorJson(request,5500);
  if(Object.keys(extra).length||!supportUuid(invoiceId)||!supportUuid(requestId)||!(lastEventId===null||supportUuid(lastEventId))||
   typeof step!=='string'||!['contacted','promised','abandoned'].includes(step)||typeof note!=='string'||!note.trim()||note.length>2000||
   (step==='promised'?typeof promisedOn!=='string':promisedOn!==null))return reply({error:'回収状況とメモを確認してください。'},400);
  if(typeof promisedOn==='string'){try{civilDate(promisedOn);}catch{return reply({error:'支払約束日を確認してください。'},400);}}
  const {user,db,role}=await requireLedgerHpAccess(siteId);
  if(role==='customer'||step==='abandoned'&&role!=='owner')throw new CustomerAccessError(403);
  const {data,error}=await db.rpc('sales_collection_note_v1',{p_actor:user.id,p_site:siteId,p_invoice:invoiceId,p_request:requestId,
   p_expected:lastEventId,p_step:step,p_promised:promisedOn,p_note:note.trim()});
  if(error||data?.saved!==true||data.requestId!==requestId)return reply({error:'回収記録を保存できません。状態または入力を確認してください。'},
   error?.code==='PT409'?409:error?.code==='22023'?400:error?.code==='42501'?403:503);
  return reply({data});
 }catch(error){return failure(error);}
}
