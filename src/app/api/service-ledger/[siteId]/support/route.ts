import {NextResponse} from 'next/server';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {parseSupportCommand,supportReceipt,supportUuid} from '@/lib/service-ledger/support-v1';
type Context={params:Promise<{siteId:string}>};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
function failure(e:unknown){if(e instanceof CustomerAccessError||e instanceof OperatorInputError)return reply({error:'アクセスまたは入力を確認してください。'},e.status);return reply({error:'結果を確認できません。入力を保持して送信結果を再確認してください。',outcome:'unknown'},503);}
export async function GET(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);
 try{const {siteId}=await params,{user,db}=await requireLedgerHpAccess(siteId),q=new URL(request.url).searchParams,id=q.get('requestId'),ticket=q.get('ticketId'),before=q.get('before'),cursor=q.get('id');
  if((id&&!supportUuid(id))||(ticket&&!supportUuid(ticket))||(cursor&&!supportUuid(cursor))||Boolean(before)!==Boolean(cursor)||(before&&(!Number.isFinite(Date.parse(before))||before.length>40)))return reply({error:'取得条件を確認してください。'},400);
  const {data,error}=id?await db.rpc('sales_command_status_v2',{p_actor:user.id,p_site:siteId,p_request:id}):await db.rpc('sales_support_read_v1',{p_actor:user.id,p_site:siteId,p_ticket:ticket,p_before:before,p_before_id:cursor});
  if(error){if(error.code==='42501')return reply({error:'参照できません。'},403);throw error;}
  return reply({data:id?supportReceipt(data,id):data});
 }catch(e){return failure(e);}
}
export async function POST(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);
 try{const {siteId}=await params,{user,db,role}=await requireLedgerHpAccess(siteId),raw=await readOperatorJson(request,24000);let b;try{b=parseSupportCommand(raw);}catch{return reply({error:'入力内容を確認してください。'},400);}
  if((b.action==='create'&&role!=='customer')||(b.action==='state'&&role==='customer'))return reply({error:'この操作は許可されていません。'},403);
  const {data,error}=await db.rpc('sales_support_write_v1',{p_actor:user.id,p_site:siteId,p_action:b.action,p_data:b.data,p_request:b.requestId,p_revision:b.revision});
  if(error){if(error.code==='42501')return reply({error:'操作権限を確認してください。'},403);if(error.code==='22023')return reply({error:'入力内容を確認してください。'},400);if(['PT409','23505'].includes(error.code))return reply({error:'状態が変更されました。入力を控えて履歴を再取得してください。'},409);throw error;}
  const receipt=supportReceipt(data,b.requestId);if(!receipt)throw Error('receipt');return reply({data:receipt});
 }catch(e){return failure(e);}
}
