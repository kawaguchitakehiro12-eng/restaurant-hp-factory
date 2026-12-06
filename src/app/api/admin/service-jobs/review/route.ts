import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {schedulerRecoveryEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(data:unknown,status:number)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 if(!schedulerRecoveryEnabled())return reply({error:'復旧記録は準備中です。'},503);
 try{
  const body=await readOperatorJson(request,5000);
  const {runId,requestId,reason,checked}=body;
  if(Object.keys(body).some(key=>!['runId','requestId','reason','checked'].includes(key))||
   !supportUuid(runId)||!supportUuid(requestId)||typeof reason!=='string'||!reason.trim()||reason.trim().length>1000||
   checked!==true)throw new OperatorInputError('照合結果を確認してください。');
  const {user,db}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_job_review_v2',{p_actor:user.id,p_run:runId,p_request:requestId,p_reason:reason.trim()});
  if(error){
   if(error.code==='PT409')return reply({error:'対象の実行状態を確認してください。'},409);
   if(error.code==='42501')return reply({error:'オーナー権限を確認してください。'},403);
   return reply({outcome:'unknown'},503);
  }
  if(data?.saved!==true||data.runId!==runId||data.requestId!==requestId||
   typeof data.reviewedAt!=='string'||!Number.isFinite(Date.parse(data.reviewedAt))){
   return reply({outcome:'unknown'},503);
  }
  return reply({outcome:'saved',runId,requestId},200);
 }catch(error){
  if(error instanceof OperatorInputError||error instanceof CustomerAccessError)return reply({error:'入力と再認証を確認してください。'},error.status);
  return reply({outcome:'unknown'},503);
 }
}
