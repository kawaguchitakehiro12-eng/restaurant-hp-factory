import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {guestSupportPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
 if(!guestSupportPreviewEnabled()||process.env.SALES_GUEST_SUPPORT_WORKFLOW_ENABLED!=='true')return reply({error:'対応履歴は準備中です。'},503);
 try{
  const {id}=await params;
  const {requestId,revision,state,draft,...extra}=await readOperatorJson(request,26000);
  if(!supportUuid(id)||!supportUuid(requestId)||typeof revision!=='number'||!Number.isInteger(revision)||revision<0||revision>=2147483647||
   (state!=='open'&&state!=='in_progress'&&state!=='closed')||typeof draft!=='string'||draft.length>4000||draft.includes('\0')||Object.keys(extra).length){
   return reply({error:'対応状況と返信案を確認してください。'},400);
  }
  const {user,db,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_guest_support_workflow_v1',{p_actor:user.id,p_ticket:id,p_reauth:reauthenticatedAt,
   p_session:sessionId,p_request:requestId,p_revision:revision,p_state:state,p_draft:draft.trim()||null});
  if(error?.code==='PT409')return reply({error:'記録が更新されています。最新の内容を確認してください。'},409);
  if(error?.code==='42501')return reply({error:'オーナー再認証が必要です。'},403);
  if(error?.code==='PT404')return reply({error:'問い合わせを確認できません。'},404);
  if(error||data?.saved!==true||data.requestId!==requestId||data.revision!==revision+1)throw Error('GUEST_SUPPORT_WORKFLOW_UNKNOWN');
  return reply(data);
 }catch(error){
  return reply({error:'保存結果を確認できません。'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);
 }
}
