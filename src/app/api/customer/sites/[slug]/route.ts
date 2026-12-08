import {exceedsProductGalleryLimit,PRODUCT_GALLERY_LIMIT} from '@/lib/stores/gallery-order';
import {customerPublicationPreviewEnabled,hpContentV3Enabled,publishedVersionPreviewEnabled} from '@/lib/service-ledger/config';
import {productPublicationIssues} from '@/lib/stores/hp-product';
import {compactCustomerBody} from '@/lib/data/site-save-transport';
import {expandCustomerBody,compactCustomerReceipt} from '@/lib/data/site-save-transport';
import {productWriteBlocked} from '@/lib/stores/hp-product-gate';
import {customerAccess} from '@/lib/customer/access';
import {mediaDevelopmentEnabled,prepareDevelopmentContent,syncDevelopmentPolicy} from '@/lib/media/development-service';
import type {CustomerContent} from '@/types/customer-site';
import {assertCustomerMedia} from '@/lib/media/customer-ownership';
import {sanitizeLogo} from '@/lib/images/logo-server';
import { NextResponse } from "next/server";
import { CustomerAccessError, getCustomerSite, requireCustomerUser } from "@/lib/customer/server";
import { CustomerInputError, parseCustomerSave } from "@/lib/customer/validation";
import { createAdminDbClient } from "@/lib/supabase/admin";
import { isSameOriginRequest } from "@/lib/auth/request-origin";

const headers={"Cache-Control":"private, no-store"};
const saveConflict=(phase:'request_revision'|'locked_write')=>NextResponse.json(
 {error:"別の画面で更新されています。再読み込みしてから編集してください。"},
 {status:409,headers:process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY==='true'?
  {...headers,'X-SAKUPAGE-Conflict-Phase':phase}:headers},
);
const editHeld=()=>NextResponse.json({error:"現在、ホームページの編集は運営側で一時停止しています。"},{status:423,headers});
function failure(error:unknown) {
  if(error instanceof CustomerAccessError) return NextResponse.json({error:error.status===401?"ログインし直してください。":error.status===404?"店舗が見つかりません。":"現在接続できません。"},{status:error.status,headers});
  if(error instanceof CustomerInputError) return NextResponse.json({error:error.message},{status:400,headers});
  return NextResponse.json({error:"処理に失敗しました。時間をおいて再度お試しください。"},{status:503,headers});
}
type Context={params:Promise<{slug:string}>};
export async function GET(_request:Request,{params}:Context) {
 try {const user=await requireCustomerUser();return NextResponse.json(await getCustomerSite(user.id,(await params).slug),{headers});}catch(error){return failure(error);}
}
export async function PATCH(request:Request,{params}:Context) {
 let writeStarted=false;
 try {
  if(!isSameOriginRequest(request)) return NextResponse.json({error:"リクエスト元を確認できません。"},{status:403,headers});
  if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return NextResponse.json({error:"JSON形式で送信してください。"},{status:415,headers});
  const user=await requireCustomerUser(),slug=(await params).slug;
  const current=await getCustomerSite(user.id,slug);
  if(current.editHeld)return editHeld();
  if(!customerAccess(current).edit)return NextResponse.json({error:"契約終了後はホームページを編集できません。"},{status:403,headers});
  const max=4_000_000;
  if(Number(request.headers.get("content-length")??0)>max) return NextResponse.json({error:"画像を減らすか小さくしてください。"},{status:413,headers});
  const reader=request.body?.getReader();if(!reader)throw new CustomerInputError("入力がありません。");
  const chunks:Uint8Array[]=[];let length=0;
  while(true){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>max){await reader.cancel();return NextResponse.json({error:"画像を減らすか小さくしてください。"},{status:413,headers});}chunks.push(part.value);}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  let body:unknown;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new CustomerInputError("入力形式が正しくありません。");}
  const compact=!!body&&typeof body==='object'&&(body as Record<string,unknown>).transport==='customer-delta-v1';
  if(compact&&(body as Record<string,unknown>).revision!==current.revision)return saveConflict('request_revision');
  let expanded;try{expanded=expandCustomerBody(body as Record<string,unknown>,current)}catch{throw new CustomerInputError("保存形式・写真参照を確認してください。");}
  const save=parseCustomerSave(expanded);
  if(exceedsProductGalleryLimit(save.content,current.content))throw new CustomerInputError('ギャラリー写真は'+PRODUCT_GALLERY_LIMIT+'枚以内にしてください。');
  if(customerPublicationPreviewEnabled(current.id)&&!publishedVersionPreviewEnabled(current.id)&&current.publishStatus==='published'){
   const issues=productPublicationIssues(current.name,save.content);
   if(issues.length)return NextResponse.json({error:'公開中の内容は保持しました。入力してください。 '+issues.join('、')},{status:422,headers});
  }
  const useVersions=publishedVersionPreviewEnabled(current.id);
  if(!useVersions&&productWriteBlocked(save.content,current.content))throw new CustomerInputError("新しいHP仕様の保存はDB互換性承認後に有効化します。");
  if(mediaDevelopmentEnabled())save.content=await prepareDevelopmentContent(save.content,user.id,current.id) as CustomerContent;
  await assertCustomerMedia(save.content,current.id);
  if(mediaDevelopmentEnabled())await syncDevelopmentPolicy(user.id,current.id,slug,save.content);
  try{save.content.photos.logo=await sanitizeLogo(save.content.photos.logo)}catch{throw new CustomerInputError("ロゴ画像を検証できません。形式・容量を確認してください。");}
  writeStarted=true;
  const db=createAdminDbClient();
  const writeStart=performance.now();
  const usesDelta=useVersions||hpContentV3Enabled();
  const {data,error}=usesDelta?await db.rpc('save_hp_content_delta_v3',{p_actor:user.id,p_id:current.id,p_expected_updated_at:save.revision,p_site_patch:{},p_content_patch:(compactCustomerBody(save.content,current) as {contentPatch?:unknown}).contentPatch??{}}):await db.rpc("save_customer_site_content",{p_user_id:user.id,p_slug:slug,p_content:save.content,p_expected_updated_at:save.revision});
  const writeEnd=performance.now();
  if(error){
    if(error.code==='PT423')return editHeld();
    if(error.code==='PT422')return NextResponse.json({error:"公開中の内容は保持しました。必須項目を確認してください。"},{status:422,headers});
    if(["PT409","40001"].includes(error.code))return saveConflict('locked_write');
    if(error.code==="42501")throw new CustomerAccessError(404);
    throw new CustomerAccessError(503);
  }
  if(mediaDevelopmentEnabled())await syncDevelopmentPolicy(user.id,current.id,slug);
  const readbackStart=performance.now();
  const saved=await getCustomerSite(user.id,slug);
  // Another writer may have committed between this request's write and readback.
  if(usesDelta&&(typeof data?.revision!=='string'||data.revision!==saved.revision))throw new CustomerAccessError(503);
  const responseHeaders=process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY==='true'?{
    ...headers,'Server-Timing':`write;dur=${(writeEnd-writeStart).toFixed(1)}, readback;dur=${(performance.now()-readbackStart).toFixed(1)}`,
  }:headers;
  return NextResponse.json(compact?compactCustomerReceipt(saved,save.content):saved,{headers:responseHeaders});
 }catch(error){const response=failure(error);if(!writeStarted)response.headers.set("X-SAKUPAGE-Save-Result","not-started");return response;}
}
