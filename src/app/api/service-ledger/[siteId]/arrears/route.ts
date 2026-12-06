import {CustomerAccessError} from '@/lib/customer/server';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {arrearsOperationsPreviewEnabled,emergencyEditPreviewEnabled} from '@/lib/service-ledger/config';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 const {siteId}=await params;
 if(!arrearsOperationsPreviewEnabled(siteId))return reply({error:'未収の重要操作は準備中です。'},503);
 try{
  const {contractId,action,reason,requestId,revision,noticeId,kind,category,...extra}=await readOperatorJson(request,5500);
  const emergency=action==='emergency_suspend'||action==='emergency_force_end';
  const editAction=action==='emergency_hold_edit'||action==='emergency_release_edit';
  if(editAction&&!emergencyEditPreviewEnabled(siteId))return reply({error:'緊急時の編集制限は準備中です。'},503);
  if(Object.keys(extra).length||!supportUuid(contractId)||!supportUuid(requestId)||typeof reason!=='string'||
   !reason.trim()||reason.length>2000||!Number.isSafeInteger(revision)||Number(revision)<1||typeof action!=='string'||
   (!emergency&&!editAction&&!['notice','suspend','resume','force_end','force_withdraw'].includes(action)))return reply({error:'操作と入力内容を確認してください。'},400);
  if(emergency?(typeof category!=='string'||!['terms','illegal','rights','impersonation','security','misuse'].includes(category)):category!==undefined){
   return reply({error:'緊急対応の理由区分を確認してください。'},400);
  }
  if(action==='notice'?(!supportUuid(noticeId)||(kind!=='suspend'&&kind!=='force_end')):
    (kind!==undefined||(['suspend','force_end'].includes(action)?!supportUuid(noticeId):noticeId!==undefined))){
   return reply({error:'対象の通知を確認してください。'},400);
  }
  const {user,db,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const base={p_actor:user.id,p_site:siteId,p_contract:contractId,
   p_reason:reason.trim(),p_request:requestId,p_revision:revision,p_reauth:reauthenticatedAt,p_session:sessionId};
  const {data,error}=editAction?await db.rpc('sales_emergency_edit_hold_v1',{...base,p_hold:action==='emergency_hold_edit'}):
   emergency?await db.rpc('sales_emergency_moderation_v1',{...base,p_action:action,p_category:category}):
   await db.rpc('sales_arrears_operation_v1',{...base,p_action:action,p_notice:noticeId??null,p_kind:kind??null});
  if(error)return reply({error:'契約・未収・通知・公開条件を確認してください。'},error.code==='42501'?403:error.code==='22023'?400:
   ['PT409','PT422','PT423','23505'].includes(error.code)?409:503);
  if(data?.saved!==true||data.requestId!==requestId)return reply({error:'操作結果を確認してください。'},503);
  return reply({data});
 }catch(error){
  return reply({error:'操作を確認できません。オーナー認証と台帳を確認してください。'},
   error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);
 }
}
