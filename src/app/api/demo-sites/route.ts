import {productWriteBlocked} from '@/lib/stores/hp-product-gate';
import {mediaDevelopmentEnabled,prepareDevelopmentContent,runDevelopmentMediaSync} from '@/lib/media/development-service';
import {assertCustomerMedia} from '@/lib/media/customer-ownership';
import {createEmptyDemoContent,type DemoSiteContent} from '@/types/demo-content';
import { readOperatorJson,validateOperatorSite,OperatorInputError } from "@/lib/api/operator-input";
import { NextResponse } from "next/server";
import { requireSupabaseAdmin } from "@/lib/api/supabase-route";
import { requireOperatorApi } from "@/lib/auth/operator";
import { getDemoSiteRepository } from "@/lib/repositories";
import { isStage6ScenarioSite,stage6ScenarioSite } from "@/lib/service-ledger/config";

export async function GET(request:Request) {
  const denied = await requireOperatorApi();
  if (denied) return denied;
  const blocked = requireSupabaseAdmin();
  if (blocked) return blocked;

  try {
    const query=new URL(request.url).searchParams;
    const offset=query.get('offset');
    const repository=getDemoSiteRepository();
    if(offset!==null){
      if(!/^(0|[1-9][0-9]{0,5})$/.test(offset))return NextResponse.json({error:'一覧ページが不正です。'},{status:400});
      if(!repository.listPage)return NextResponse.json({error:'一覧の分割取得を利用できません。'},{status:503});
      return NextResponse.json(await repository.listPage(Number(offset),query.get('summary')==='1'),{headers:{'Cache-Control':'no-store'}});
    }
    const sites = await repository.list();
    return NextResponse.json(sites);
  } catch (error) {
    if(error&&typeof error==="object"&&"code" in error&&["PT409","23505"].includes(String(error.code)))return NextResponse.json({error:"別の画面で更新されたか、URLが重複しています。編集内容を控えて再読み込みしてください。"},{status:409});
    if(error instanceof OperatorInputError)return NextResponse.json({error:error.message},{status:error.status});
    console.error("[GET /api/demo-sites]");
    return NextResponse.json({ error: "Failed to load demo sites" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireOperatorApi();
  if (denied) return denied;
  const blocked = requireSupabaseAdmin();
  if (blocked) return blocked;

  try {
    const input = validateOperatorSite(await readOperatorJson(request));
    if ((input.id===stage6ScenarioSite||input.storeSlug===stage6ScenarioSite)&&
      (input.storeSlug!==stage6ScenarioSite||!isStage6ScenarioSite(input.storeSlug))) {
      return NextResponse.json({error:"予約済みの検証店舗URLです。"},{status:403});
    }
    const site = isStage6ScenarioSite(input.storeSlug)?{...input,id:stage6ScenarioSite}:input;
    if(productWriteBlocked(site.content))throw new OperatorInputError("新しいHP仕様の保存はDB互換性承認後に有効化します。");
    if(site.siteContractStatus!=="demo" || site.publishStatus!=="draft" || site.customerId || site.initialPassword) {
      return NextResponse.json({error:"新規デモ以外の作成には専用の契約処理を使用してください。"},{status:400});
    }
    let created; if(mediaDevelopmentEnabled()&&site.content){const stub=await getDemoSiteRepository().create({...site,content:createEmptyDemoContent()});const content=await prepareDevelopmentContent(site.content,'operator',site.id) as DemoSiteContent;await assertCustomerMedia(content,site.id);created=await getDemoSiteRepository().update({...stub,content});await runDevelopmentMediaSync();}else {if(site.content)await assertCustomerMedia(site.content,site.id);created=await getDemoSiteRepository().create(site);}
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if(error&&typeof error==="object"&&"code" in error&&["PT409","23505"].includes(String(error.code)))return NextResponse.json({error:"別の画面で更新されたか、URLが重複しています。編集内容を控えて再読み込みしてください。"},{status:409});
    if(error instanceof OperatorInputError)return NextResponse.json({error:error.message},{status:error.status});
    console.error("[POST /api/demo-sites]");
    return NextResponse.json({ error: "Failed to create demo site" }, { status: 500 });
  }
}
