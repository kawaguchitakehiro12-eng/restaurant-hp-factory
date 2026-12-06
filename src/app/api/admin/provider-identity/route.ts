import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {providerIdentityPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(!providerIdentityPreviewEnabled())return reply({error:'発行事業者の設定は準備中です。'},503);
 try{
  const {id,revision,entityType,legalName,tradeName,address,reason,...extra}=await readOperatorJson(request,6000);
  const field=(v:unknown,max:number,optional=false)=>typeof v==='string'&&v.length<=max&&(optional||v.trim().length>0)&&
   !Array.from(v,char=>char.charCodeAt(0)).some(code=>code<32||code===127);
  if(Object.keys(extra).length||!supportUuid(id)||typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<0||revision>=2147483647||
   (entityType!=='sole_proprietor'&&entityType!=='corporation')||!field(legalName,300)||!field(tradeName,120,true)||!field(address,300)||!field(reason,500)){
   return reply({error:'事業者名、住所と変更理由を確認してください。'},400);
  }
  const {user,db,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const {error,data}=await db.rpc('sales_provider_identity_v1',{p_actor:user.id,p_request:id,p_expected:revision,
   p_profile:{entityType,legalName:String(legalName).trim(),tradeName:String(tradeName).trim(),address:String(address).trim()},
   p_reason:String(reason).trim(),p_reauthenticated_at:reauthenticatedAt,p_session:sessionId});
  if(error?.code==='PT409')return reply({error:'設定が更新されています。最新の内容を確認してください。'},409);
  if(error?.code==='42501')return reply({error:'オーナー再認証が必要です。'},403);
  if(error||data?.saved!==true||data.requestId!==id||data.revision!==revision+1)throw Error('PROVIDER_IDENTITY_UNKNOWN');
  return reply({saved:true,id,revision:data.revision});
 }catch(error){
  return reply({error:'設定結果を確認できません。'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);
 }
}
