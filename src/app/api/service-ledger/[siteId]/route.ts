import {NextResponse} from 'next/server';
import {requireCustomerUser,CustomerAccessError} from '@/lib/customer/server';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const actions=new Set(['cancel','withdraw','reminder','issue','notice','suspend','force_end','force_withdraw','exception_cancel','assign','link_revoke']);
const ownerActions=new Set(['issue','notice','suspend','force_end','force_withdraw','exception_cancel','assign','link_revoke']);
type Context={params:Promise<{siteId:string}>};
async function access(siteId:string){
 const user=await requireCustomerUser(),db=createAdminDbClient();
 // API verifies membership independently. RPC rechecks current DB assignments under lock.
 const {data:staff,error:staffError}=await db.from('service_staff').select('role').eq('user_id',user.id).eq('active',true).maybeSingle();
 if(staffError)throw new CustomerAccessError(503);
 const {data:site,error}=await db.from('demo_sites').select('current_staff_id,customer:customers(auth_user_id)').eq('id',siteId).maybeSingle();
 if(error)throw new CustomerAccessError(503);
 const customers=site?Array.isArray(site.customer)?site.customer:[site.customer]:[];
 const role=staff?.role==='owner'?'owner':staff?.role==='staff'&&site?.current_staff_id===user.id?'staff':customers.some(c=>c?.auth_user_id===user.id)?'customer':null;
 if(!site||!role)throw new CustomerAccessError(403);
 return {user,db,role};
}
function failure(e:unknown){if(e instanceof CustomerAccessError)return reply({error:'台帳へのアクセスを確認できません。'},e.status);if(e instanceof OperatorInputError)return reply({error:e.message},e.status);return reply({error:'処理結果を確認できません。入力とリクエストIDを保持し、照合してください。',outcome:'unknown'},503);}
export async function GET(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'台帳は未有効です。'},503);
 try{const {siteId}=await params,{user,db}=await access(siteId),id=new URL(request.url).searchParams.get('requestId');
  if(id&&!/^[0-9a-f-]{36}$/i.test(id))return reply({error:'リクエストIDを確認してください。'},400);
  const {data,error}=id?await db.rpc('sales_command_status_v2',{p_actor:user.id,p_site:siteId,p_request:id}):await db.rpc('sales_snapshot_v2',{p_actor:user.id,p_site:siteId});
  if(error)throw error;return reply({data});
 }catch(e){return failure(e);}
}
export async function POST(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'台帳は未有効です。'},503);
 try{const {siteId}=await params,{user,db,role}=await access(siteId),body=await readOperatorJson(request,24000);
  if(Object.keys(body).some(k=>!['action','data','requestId','revision'].includes(k))||typeof body.action!=='string'||!actions.has(body.action)||typeof body.requestId!=='string'||!/^[0-9a-f-]{36}$/i.test(body.requestId)||!Number.isSafeInteger(body.revision)||Number(body.revision)<1||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return reply({error:'入力形式を確認してください。'},400);
  if(ownerActions.has(body.action)?role!=='owner':role!=='customer')return reply({error:'この操作は許可されていません。'},403);
  const {data,error}=await db.rpc('sales_ledger_command_v2',{p_actor:user.id,p_site:siteId,p_action:body.action,p_data:body.data,p_request:body.requestId,p_revision:body.revision});
  if(error){if(error.code==='42501')return reply({error:'操作権限を確認してください。'},403);if(['PT409','23505'].includes(error.code))return reply({error:'状態が変更されたか、既に処理済みです。再取得してください。'},409);throw error;}
  return reply({data});
 }catch(e){return failure(e);}
}
