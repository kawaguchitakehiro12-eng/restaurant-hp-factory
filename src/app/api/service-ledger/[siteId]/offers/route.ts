import {createHash} from 'node:crypto';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {isStripeApplicationFixture} from '@/lib/service-ledger/stripe-sandbox-config';
import {CustomerAccessError} from '@/lib/customer/server';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'},uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
type Context={params:Promise<{siteId:string}>};
function requireOfferFixture(siteId:string){
 if(process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
  (process.env.SAKUPAGE_INTEGRATED_STAGE!=='editor-media-stripe'||!isStripeApplicationFixture(siteId)))throw new CustomerAccessError(403);
}
function legal(value:unknown){const v=value as Record<string,unknown>|null;if(!v||Array.isArray(v)||Object.keys(v).some(k=>!['version','text'].includes(k))||typeof v.version!=='string'||!v.version.trim()||v.version.length>100||typeof v.text!=='string'||!v.text.trim()||Buffer.byteLength(v.text)>200000)throw new OperatorInputError('規約の版と全文を確認してください。');return{version:v.version.trim(),text:v.text,sha256:createHash('sha256').update(v.text).digest('hex')};}
export async function GET(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return Response.json({error:'未有効です。'},{status:503,headers});
 try{const {siteId}=await params;requireOfferFixture(siteId);const {user,db,role}=await requireLedgerHpAccess(siteId);if(role!=='owner')throw new CustomerAccessError(403);
  const query=new URL(request.url).searchParams,id=query.get('id');if([...query.keys()].some(k=>k!=='id')||id&&!uuid(id))throw new OperatorInputError('取得条件を確認してください。');
  const {data,error}=await db.rpc('sales_offer_read_v4',{p_actor:user.id,p_site:siteId,p_offer:id});if(error)throw new CustomerAccessError(error.code==='42501'?403:503);return Response.json({data,testOnly:true},{headers});
 }catch(error){return Response.json({error:'テスト用契約条件を取得できません。'},{status:error instanceof CustomerAccessError?error.status:error instanceof OperatorInputError?error.status:503,headers});}
}
export async function POST(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return Response.json({error:'未有効です。'},{status:503,headers});
 try{const {siteId}=await params;requireOfferFixture(siteId);const access=await requireLedgerHpAccess(siteId);if(access.role!=='owner')throw new CustomerAccessError(403);const fresh=await requireFreshLedgerOwner();if(fresh.user.id!==access.user.id)throw new CustomerAccessError(403);
  const body=await readOperatorJson(request,450000),approve=body.action==='approve',keys=approve?['action','offerId','version','price','terms','privacy','reason','requestId','testOnly']:['action','offerId','reason','requestId','testOnly'];
  if(Object.keys(body).some(k=>!keys.includes(k))||!['approve','revoke'].includes(String(body.action))||!uuid(body.offerId)||!uuid(body.requestId)||body.testOnly!==true||typeof body.reason!=='string'||!body.reason.trim()||body.reason.length>2000||approve&&(typeof body.version!=='string'||!body.version.trim()||body.version.length>100))throw new OperatorInputError('テスト条件・対象ID・理由を確認してください。');
  if(approve){const p=body.price as Record<string,unknown>|null;if(!p||Array.isArray(p)||Object.keys(p).some(k=>!['netYen','taxYen','taxBps','grossYen','version'].includes(k))||p.netYen!==2980||p.taxYen!==298||p.taxBps!==1000||p.grossYen!==3278||typeof p.version!=='string'||!p.version.trim()||p.version.length>100)throw new OperatorInputError('確定済み料金の設定を確認してください。');}
  const common={p_actor:fresh.user.id,p_site:siteId,p_offer:body.offerId,p_reason:body.reason,p_request:body.requestId,p_reauthenticated_at:fresh.reauthenticatedAt,p_session:fresh.sessionId};
  const {data,error}=approve?await fresh.db.rpc('sales_offer_approve_v5',{...common,p_version:body.version,p_price:body.price,p_terms:legal(body.terms),p_privacy:legal(body.privacy)}):await fresh.db.rpc('sales_offer_revoke_v4',common);
  if(error){if(['PT409','23505'].includes(error.code))return Response.json({error:'処理済みか状態が変更されています。一覧を確認してください。'},{status:409,headers});if(error.code==='22023')throw new OperatorInputError('承認済み料金・規約の形式を確認してください。');if(error.code==='42501')throw new CustomerAccessError(403);throw Error('OFFER_RESULT_UNKNOWN');}
  if(data?.saved!==true||data.offerId!==body.offerId||typeof data.replayed!=='boolean')throw Error('OFFER_RESULT_UNKNOWN');
  return Response.json({data,testOnly:true,realContractEnabled:false},{headers});
 }catch(error){const status=error instanceof CustomerAccessError?error.status:error instanceof OperatorInputError?error.status:503;return Response.json({error:status===403?'オーナー権限と5分以内の二要素再認証を確認してください。':error instanceof OperatorInputError?error.message:'設定結果が不明です。自動再送せず一覧・履歴で確認してください。',...(status===503?{outcome:'unknown'}:{})},{status,headers});}
}
