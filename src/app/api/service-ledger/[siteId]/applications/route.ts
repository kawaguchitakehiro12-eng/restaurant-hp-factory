import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {CustomerAccessError} from '@/lib/customer/server';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
type Context={params:Promise<{siteId:string}>};
export async function GET(_request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return Response.json({error:'未有効です。'},{status:503,headers});
 try{const {siteId}=await params,{user,db,role}=await requireLedgerHpAccess(siteId);if(role!=='owner')throw new CustomerAccessError(403);
  const {data,error}=await db.rpc('sales_application_list_v3',{p_actor:user.id,p_site:siteId});if(error)throw error;return Response.json({data},{headers});
 }catch(error){return Response.json({error:'申込URLの状態を取得できません。'},{status:error instanceof CustomerAccessError?error.status:503,headers});}
}
export async function POST(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return Response.json({error:'未有効です。'},{status:503,headers});
 try{const {siteId}=await params,access=await requireLedgerHpAccess(siteId);if(access.role!=='owner')throw new CustomerAccessError(403);
  const fresh=await requireFreshLedgerOwner();if(fresh.user.id!==access.user.id)throw new CustomerAccessError(403);
  const body=await readOperatorJson(request,2000);if(Object.keys(body).some(k=>!['action','email','id','requestId'].includes(k))||!['issue','revoke'].includes(String(body.action))||typeof body.requestId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.requestId))throw new OperatorInputError('入力形式を確認してください。');
  const issue=body.action==='issue',token=issue?randomBytes(32).toString('base64url'):null,id=issue?randomUUID():body.id;
  if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)||issue&&(typeof body.email!=='string'||body.email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(body.email)))throw new OperatorInputError('宛先または対象URLを確認してください。');
  const {data,error}=await fresh.db.rpc('sales_ledger_command_v2',{p_actor:fresh.user.id,p_site:siteId,p_action:issue?'link_issue':'link_revoke',p_data:issue?{id,email:String(body.email).trim().toLowerCase(),tokenHash:createHash('sha256').update(token!).digest('hex')}:{id},p_request:body.requestId,p_revision:1});
  if(error){if(['PT409','23505'].includes(error.code))return Response.json({error:'処理済みか状態が変更されています。状態を再取得してください。'},{status:409,headers});if(error.code==='42501')throw new CustomerAccessError(403);throw error;}
  // Fragment is absent from HTTP access logs/referrers; raw token is never stored in the ledger.
  return Response.json({data,id,...(token?{applicationPath:'/application#application='+token}:{}),contractEstablished:false},{headers});
 }catch(error){const status=error instanceof CustomerAccessError?error.status:error instanceof OperatorInputError?error.status:503;return Response.json({error:status===403?'操作権限または5分以内の二要素再認証を確認してください。':error instanceof OperatorInputError?error.message:'処理結果が不明です。自動再送せず、URLの状態を確認してください。',...(status===503?{outcome:'unknown'}:{})},{status,headers});}
}
