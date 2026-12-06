import {NextResponse} from 'next/server';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireLedgerHpAccess as access} from '@/lib/service-ledger/server';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {arrearsOperationsPreviewEnabled,ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {todayJst} from '@/lib/operations/model';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const actions=new Set(['cancel','withdraw','reminder','reminder_off','issue','notice','suspend','force_end','force_withdraw','exception_cancel','assign','link_revoke']);
const ownerActions=new Set(['issue','notice','suspend','force_end','force_withdraw','exception_cancel','assign','link_revoke']);
type Context={params:Promise<{siteId:string}>};
function failure(e:unknown){if(e instanceof CustomerAccessError)return reply({error:'台帳へのアクセスを確認できません。'},e.status);if(e instanceof OperatorInputError)return reply({error:e.message},e.status);return reply({error:'処理結果を確認できません。入力とリクエストIDを保持し、照合してください。',outcome:'unknown'},503);}
export async function GET(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'台帳は未有効です。'},503);
 try{const {siteId}=await params,{user,db}=await access(siteId),id=new URL(request.url).searchParams.get('requestId');
  if(id&&!/^[0-9a-f-]{36}$/i.test(id))return reply({error:'リクエストIDを確認してください。'},400);
  const {data,error}=id?await db.rpc('sales_command_status_v2',{p_actor:user.id,p_site:siteId,p_request:id}):await db.rpc('sales_snapshot_v2',{p_actor:user.id,p_site:siteId});
  if(error)throw error;const safe=id?(data?.saved===true&&data?.requestId===id?{saved:true,requestId:id,replayed:data.replayed===true}:null):data;return reply({data:safe,...(!id?{checkedOn:todayJst()}:{})});
 }catch(e){return failure(e);}
}
export async function POST(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'台帳は未有効です。'},503);
 try{const {siteId}=await params,{user,db,role}=await access(siteId),body=await readOperatorJson(request,24000);
  if(Object.keys(body).some(k=>!['action','data','requestId','revision'].includes(k))||typeof body.action!=='string'||!actions.has(body.action)||typeof body.requestId!=='string'||!/^[0-9a-f-]{36}$/i.test(body.requestId)||!Number.isSafeInteger(body.revision)||Number(body.revision)<1||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return reply({error:'入力形式を確認してください。'},400);
  if(ownerActions.has(body.action)?role!=='owner':role!=='customer')return reply({error:'この操作は許可されていません。'},403);
  if(arrearsOperationsPreviewEnabled(siteId)&&['notice','suspend','force_end','force_withdraw'].includes(body.action)){
   return reply({error:'未収に伴う重要操作は未収管理から実行してください。'},409);
  }
  if(ownerActions.has(body.action)){try{const fresh=await requireFreshLedgerOwner();if(fresh.user.id!==user.id)throw Error();}catch{return reply({error:'重要操作には認証アプリによる再認証が必要です。',code:'REAUTH_REQUIRED',reauthUrl:'/admin/security'},403);}}
  const {data,error}=await db.rpc(role==='customer'?(body.action==='cancel'?'sales_customer_cancel_v4':'sales_customer_command_v3'):'sales_ledger_command_v2',{p_actor:user.id,p_site:siteId,p_action:body.action,p_data:body.data,p_request:body.requestId,p_revision:body.revision});
  if(error){if(error.code==='42501')return reply({error:'操作権限を確認してください。'},403);if(error.code==='22023')return reply({error:'入力内容を確認してください。'},400);if(['PT409','23505'].includes(error.code))return reply({error:'状態が変更されたか、既に処理済みです。再取得してください。'},409);throw error;}
  return reply({data});
 }catch(e){return failure(e);}
}
