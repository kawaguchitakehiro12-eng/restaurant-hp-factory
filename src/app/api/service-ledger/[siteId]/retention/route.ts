import {CustomerAccessError} from '@/lib/customer/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {planContentRetentionV1} from '@/lib/service-ledger/content-retention-v1';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {checkOperatorMutation,OperatorInputError} from '@/lib/api/operator-input';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET(_request:Request,{params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled()||process.env.SALES_CONTENT_RETENTION_ASSESSMENT_ENABLED!=='true'){
  return reply({error:'保存期限の確認は準備中です。'},503);
 }
 try{
  const {siteId}=await params;
  const {db,user,role}=await requireLedgerHpAccess(siteId);
  if(role!=='owner')return reply({error:'オーナーのみ確認できます。'},403);
  const {data,error}=await db.rpc('sales_content_retention_facts_v1',{p_actor:user.id,p_site:siteId});
  if(error?.code==='42501')return reply({error:'閲覧権限を確認してください。'},403);
  if(error||data?.siteId!==siteId||typeof data.deleted!=='boolean')throw Error('RETENTION_FACTS_UNAVAILABLE');
  const decision=data.deleted?{state:'deleted'}:planContentRetentionV1(data.facts);
  return reply({data:{decision:{...decision,deletionAuthorized:false}}});
 }catch(error){
  return reply({error:'保存期限を確認できません。'},error instanceof CustomerAccessError?error.status:503);
 }
}

/** Creates a deduplicated TEST notice only. Publication, sending and deletion stay separate. */
export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled()||process.env.SALES_CONTENT_RETENTION_NOTICE_ENABLED!=='true'){
  return reply({error:'保存期限の通知準備は未有効です。'},503);
 }
 try{
  checkOperatorMutation(request);
  const {siteId}=await params;
  if(!/^synthetic-retention-[a-z0-9-]{1,80}$/.test(siteId))return reply({error:'検証用の店舗を指定してください。'},403);
  const {db,user,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_prepare_retention_notice_v1',{
   p_actor:user.id,p_site:siteId,p_reauth:reauthenticatedAt,p_session:sessionId,
  });
  if(error?.code==='42501')return reply({error:'権限を確認してください。'},403);
  if(error?.code==='PT409')return reply({error:'保存期限または申込状態を確認してください。'},409);
  if(error||data?.saved!==true||!supportUuid(data.outboxId)||typeof data.replayed!=='boolean')throw Error('RETENTION_NOTICE_UNKNOWN');
  return reply({data:{state:'prepared',testOnly:true,replayed:data.replayed}});
 }catch(error){
  const status=error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503;
  return reply({error:'通知準備の結果を確認できません。'},status);
 }
}
