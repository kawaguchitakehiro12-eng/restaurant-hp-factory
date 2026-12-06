import {NextResponse} from 'next/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {CustomerAccessError} from '@/lib/customer/server';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {supportUuid} from '@/lib/service-ledger/support-v1';
type Context={params:Promise<{siteId:string}>};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(_request:Request,{params}:Context){if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);try{const {siteId}=await params,{user,db}=await requireLedgerHpAccess(siteId),{data,error}=await db.rpc('sales_domain_read_v1',{p_actor:user.id,p_site:siteId});if(error)throw new CustomerAccessError(error.code==='42501'?403:503);return reply({data});}catch(e){return reply({error:'ドメイン情報を取得できません。'},e instanceof CustomerAccessError?e.status:503);}}
export async function POST(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);
 try{const {siteId}=await params,{user,db,role}=await requireLedgerHpAccess(siteId);if(role!=='owner')return reply({error:'オーナー専用です。'},403);
  const body=await readOperatorJson(request,5000);if(Object.keys(body).some(k=>!['action','data','requestId','revision'].includes(k))||typeof body.action!=='string'||!['request','approve','stop_renewal'].includes(body.action)||!supportUuid(body.requestId)||!Number.isSafeInteger(body.revision)||Number(body.revision)<0||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return reply({error:'入力内容を確認してください。'},400);
  const fresh=await requireFreshLedgerOwner();if(fresh.user.id!==user.id)throw new CustomerAccessError(403);
  const {data,error}=await db.rpc('sales_domain_command_v1',{p_actor:user.id,p_site:siteId,p_action:body.action,p_data:body.data,p_request:body.requestId,p_revision:body.revision,p_reauthenticated_at:fresh.reauthenticatedAt,p_session:fresh.sessionId});
  if(error)return reply({error:error.code==='PT409'?'状態が変更されています。再読み込みしてください。':'処理結果を確認できません。再実行前に台帳を確認してください。',outcome:error.code==='PT409'?'conflict':'unknown'},error.code==='42501'?403:error.code==='22023'?400:error.code==='PT409'?409:503);
  const r=data as Record<string,unknown>|null;if(r?.saved!==true||r.requestId!==body.requestId||r.siteId!==siteId||!Number.isSafeInteger(r.revision)||r.purchaseAuthorized!==false)throw Error();return reply({data});
 }catch(e){return reply({error:'処理結果を確認できません。入力内容を控えて台帳を確認してください。',outcome:'unknown'},e instanceof CustomerAccessError||e instanceof OperatorInputError?e.status:503);}
}
