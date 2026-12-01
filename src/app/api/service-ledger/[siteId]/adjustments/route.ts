import {NextResponse} from 'next/server';
import {CustomerAccessError} from '@/lib/customer/server';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled())return reply({error:'台帳は未有効です。'},503);
 try{const {siteId}=await params,access=await requireLedgerHpAccess(siteId),fresh=await requireFreshLedgerOwner();
  if(access.role!=='owner'||fresh.user.id!==access.user.id)throw new CustomerAccessError(403);
  const body=await readOperatorJson(request,12000);
  if(Object.keys(body).some(k=>!['action','invoiceId','paymentEventId','amountYen','reason','requestId','revision'].includes(k))||!['credit','void','refund_request'].includes(String(body.action))||!uuid(body.invoiceId)||!uuid(body.requestId)||!Number.isSafeInteger(body.revision)||Number(body.revision)<1||typeof body.reason!=='string'||!body.reason.trim()||body.reason.length>2000||body.action!=='void'&&(!Number.isSafeInteger(body.amountYen)||Number(body.amountYen)<1)||body.action==='refund_request'&&!uuid(body.paymentEventId))return reply({error:'金額・理由・操作IDを確認してください。'},400);
  const common={p_actor:fresh.user.id,p_site:siteId,p_invoice:body.invoiceId,p_amount:body.action==='void'?null:body.amountYen,p_reason:body.reason,p_request:body.requestId,p_revision:body.revision,p_reauthenticated_at:fresh.reauthenticatedAt,p_session:fresh.sessionId};
  const {data,error}=body.action==='refund_request'?await fresh.db.rpc('sales_request_refund_v3',{...common,p_payment:body.paymentEventId}):await fresh.db.rpc('sales_adjust_invoice_v3',{...common,p_kind:body.action});
  if(error){if(['PT409','23505'].includes(error.code))return reply({error:'請求状態が変わったか処理中です。照合してから再試行してください。'},409);if(error.code==='42501')throw new CustomerAccessError(403);if(error.code==='22023')return reply({error:'減額・返金可能な金額を確認してください。'},400);throw error;}
  return reply({data,providerDispatchEnabled:false});
 }catch(e){if(e instanceof CustomerAccessError)return reply({error:'運営オーナーの新しい二要素認証が必要です。',code:'REAUTH_REQUIRED',reauthUrl:'/admin/security'},e.status);if(e instanceof OperatorInputError)return reply({error:e.message},e.status);return reply({error:'結果不明です。同じ操作IDを保持して照合してください。',outcome:'unknown'},503);}
}
