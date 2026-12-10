import { NextResponse } from "next/server";
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {CustomerAccessError} from '@/lib/customer/server';
import { requireOperatorApi } from "@/lib/auth/operator";
import { readOperatorJson,OperatorInputError } from "@/lib/api/operator-input";
import { getDemoSiteRepository } from "@/lib/repositories";
import { createAdminDbClient } from "@/lib/supabase/admin";
import { parseCustomerContent } from "@/lib/customer/validation";
import { ensureDemoContent } from "@/types/demo-content";
import { arrearsOperationsPreviewEnabled,publishedVersionPreviewEnabled,stage3RecontractFixtureId } from "@/lib/service-ledger/config";
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
 const denied=await requireOperatorApi();if(denied)return denied;
 try{
  const body=await readOperatorJson(request,2048);
  if(body.action==='restore-recontract'){
   const {id}=await params;
   if(id!==stage3RecontractFixtureId||!publishedVersionPreviewEnabled(id))return NextResponse.json({error:'この店舗では復元操作を利用できません。'},{status:403,headers});
   if(Object.keys(body).some(k=>!['action','contentRevision'].includes(k))||typeof body.contentRevision!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(body.contentRevision)||!Number.isFinite(Date.parse(body.contentRevision)))throw new OperatorInputError('保存済みの内容を確認してから操作してください。');
   const fresh=await requireFreshLedgerOwner();
   const {data,error}=await fresh.db.rpc('sales_owner_recontract_publish_v1',{
    p_actor:fresh.user.id,p_site:id,p_reauthenticated_at:fresh.reauthenticatedAt,
    p_session:fresh.sessionId,p_content_revision:body.contentRevision,
   });
   if(error?.code==='42501')throw new CustomerAccessError(403);
   if(error?.code==='PT409')return NextResponse.json({error:'復元条件を満たしていないか、店舗情報が変わりました。一覧を再読み込みしてください。'},{status:409,headers});
   if(error?.code==='PT422')return NextResponse.json({error:'公開前に必須項目と、利用できない画像がないかを確認してください。'},{status:422,headers});
   if(error||data?.visible!==true)throw Error('RECONTRACT_PUBLICATION_RESULT_UNKNOWN');
   return NextResponse.json({site:await getDemoSiteRepository().findById(id)},{headers});
  }
  if(Object.keys(body).some(k=>!["action","expectedPublishStatus"].includes(k))||!["suspend","resume"].includes(String(body.action))||!["draft","published","suspended"].includes(String(body.expectedPublishStatus)))throw new OperatorInputError("操作内容を確認してください。");
  const {id}=await params,repo=getDemoSiteRepository(),site=await repo.findById(id);
  if(!site)return NextResponse.json({error:"店舗が見つかりません。"},{status:404,headers});
  if(body.action==='resume'&&site.siteContractStatus==='contracted'&&publishedVersionPreviewEnabled(id)){
   return NextResponse.json({error:'このHPは公開版の更新が必要です。契約と保存済み内容を確認してから公開してください。'},{status:409,headers});
  }
  if(site.siteContractStatus==='contracted'&&arrearsOperationsPreviewEnabled(id)){
   const {data,error}=await createAdminDbClient().from('sales_contracts').select('id').eq('site_id',id).limit(1).maybeSingle();
   if(error)throw Error('CANONICAL_VISIBILITY_UNAVAILABLE');
   if(data)return NextResponse.json({error:'契約済みHPの公開停止・再開は契約台帳から操作してください。'},{status:409,headers});
  }
  if(site.publishStatus!==body.expectedPublishStatus||!["demo","contracted"].includes(site.siteContractStatus))return NextResponse.json({error:"店舗状態が変わりました。一覧を再読み込みしてください。"},{status:409,headers});
  const status=body.action==="suspend"?"suspended":site.siteContractStatus==="demo"?"draft":"published";
  if(status==="published"){
   const c=ensureDemoContent(site.content);
   try{parseCustomerContent({basicInfo:c.basicInfo,photos:c.photos,menus:c.menus,topics:c.topics});}catch{throw new OperatorInputError("公開する店舗情報を確認してください。");}
   if(!site.customerId||!c.basicInfo.address.trim()||!c.basicInfo.phone.trim()||!(c.basicInfo.businessHours.trim()||c.basicInfo.weekdayHours.trim())||!c.photos.hero||!c.menus.some(m=>m.visible&&m.name.trim()))throw new OperatorInputError("公開前に住所・店舗電話・営業時間・写真・メニューを登録してください。");
  }
  const {error}=await createAdminDbClient().rpc('set_site_visibility_v1',{p_id:id,p_action:body.action,p_expected_publish_status:site.publishStatus,p_expected_contract_status:site.siteContractStatus,p_expected_updated_at:site.contentRevision??null});
  if(error){if(error.code==='PT409')return NextResponse.json({error:'店舗情報が変わりました。再読み込みしてから操作してください。'},{status:409,headers});if(error.code==='22023')throw new OperatorInputError('公開する店舗情報を確認してください。');return NextResponse.json({error:'状態を保存できませんでした。再操作前に一覧を確認してください。'},{status:503,headers});}
  return NextResponse.json({site:await repo.findById(id)},{headers});
 }catch(error){if(error instanceof CustomerAccessError)return NextResponse.json({error:"オーナー権限と直近5分以内の二要素再認証を確認してください。"},{status:error.status,headers});return NextResponse.json({error:error instanceof OperatorInputError?error.message:"現在接続できません。再操作前に状態を確認してください。"},{status:error instanceof OperatorInputError?error.status:503,headers});}
}
