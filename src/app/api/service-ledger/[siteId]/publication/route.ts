import {hasPrivateEditorImage,isolatedPublicMediaEnabled} from '@/lib/media/public-editor-media';
import {editingMediaSite} from '@/lib/media/isolated-editor-service';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {customerPublicationPreviewEnabled,publishedVersionPreviewEnabled,stage3RecontractFixtureId} from '@/lib/service-ledger/config';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';

const reply=(body:unknown,status=200,timing?:string)=>Response.json(body,{status,headers:{
 'Cache-Control':'private, no-store',
 ...(timing&&process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY==='true'?{'Server-Timing':timing}:{}),
}});
export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 const {siteId}=await params;
 if(!customerPublicationPreviewEnabled(siteId))return reply({error:'公開設定は準備中です。'},503);
 try{
  const {visible,revision,...extra}=await readOperatorJson(request,500);
  if(Object.keys(extra).length||typeof visible!=='boolean'||
   visible&&(typeof revision!=='string'||revision.length>45||!Number.isFinite(Date.parse(revision)))||
   !visible&&revision!==null)return reply({error:'公開内容を確認してください。'},400);
  const authStart=performance.now();
  const {user,role,db}=await requireLedgerHpAccess(siteId);
  const authEnd=performance.now();
  if(role!=='customer')return reply({error:'公開設定の権限を確認してください。'},403);
  if(visible&&(siteId===editingMediaSite||siteId===stage3RecontractFixtureId)&&!isolatedPublicMediaEnabled(siteId)){
   const {data:draft,error}=await db.from('store_content').select('content,updated_at').eq('site_id',siteId).maybeSingle();
   if(error)return reply({error:'保存済み内容を確認できません。'},503);
   if(!draft||Date.parse(draft.updated_at)!==Date.parse(String(revision)))return reply({error:'編集内容を再読み込みしてください。'},409);
   if(hasPrivateEditorImage(draft.content))return reply({error:'画像の公開配信が未設定です。現在の公開内容は維持されています。'},422);
  }
  const writeStart=performance.now();
  const {data,error}=await db.rpc(publishedVersionPreviewEnabled(siteId)?'sales_customer_publication_v2':'sales_customer_publication_v1',{p_actor:user.id,p_site:siteId,p_visible:visible,p_content_revision:revision});
  if(error?.code==='PT423')return reply({error:'運営側で公開操作を一時停止しています。'},423);
  if(error)return reply({error:'契約状態、保存済み内容、公開停止の状態を確認してください。'},
   error.code==='42501'?403:error.code==='PT409'?409:error.code==='PT422'?422:503);
  if(data?.visible!==visible||typeof data.slug!=='string')return reply({error:'最新の公開状態を確認してください。'},503);
  return reply({data},200,`access;dur=${(authEnd-authStart).toFixed(1)}, checks;dur=${(writeStart-authEnd).toFixed(1)}, publication;dur=${(performance.now()-writeStart).toFixed(1)}`);
 }catch(error){return reply({error:'公開設定を確認してください。'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);}
}

export async function PATCH(request:Request,{params}:{params:Promise<{siteId:string}>}){
 const {siteId}=await params;
 if(!customerPublicationPreviewEnabled(siteId))return reply({error:'公開設定は準備中です。'},503);
 try{
  const {name,...extra}=await readOperatorJson(request,600);
  if(Object.keys(extra).length||typeof name!=='string'||!name.trim()||name.trim().length>100){
   return reply({error:'店舗名を100文字以内で入力してください。'},400);
  }
  const {user,role,db}=await requireLedgerHpAccess(siteId);
  if(role!=='customer')return reply({error:'店舗名を編集する権限を確認してください。'},403);
  const {data,error}=await db.rpc('sales_customer_fill_store_name_v1',{p_actor:user.id,p_site:siteId,p_name:name.trim()});
  if(error?.code==='PT423')return reply({error:'運営側で店舗名の編集を一時停止しています。'},423);
  if(error||data!==true)return reply({error:'店舗名を保存できません。最新の契約・公開状態を確認してください。'},
   error?.code==='42501'?403:error?.code==='PT409'?409:503);
  return reply({saved:true});
 }catch(error){return reply({error:'店舗名を保存できません。'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);}
}
