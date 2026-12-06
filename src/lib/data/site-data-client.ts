import {browserApiFetch,apiErrorMessage,readApiJson,SaveResultUnknownError} from "@/lib/browser/api-fetch";
import {compactSiteSave,expandSavedSite} from './site-save-transport';
import {serializeSaveBody} from "@/lib/data/json-body";
import type { CustomerAccount } from "@/types/admin";
import type { DemoSite } from "@/types/demo";
import type { DemoSiteContent } from "@/types/demo-content";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { throwIfAuthError } from "@/lib/data/api-errors";
import {
  isPublicStoreResolution,
  type PublicStoreResolution,
} from "@/lib/stores/demo-to-store";

export { isSupabaseConfigured };

async function parseJson<T>(response: Response): Promise<T> {
  if(response.status===403){
    const details=await response.clone().json().catch(()=>null);
    if(details?.code==="ORIGIN_MISMATCH")throw new Error("編集画面の接続先を確認できません。同じPreviewの編集画面を開き直してください。");
    if(details?.code==="MFA_REQUIRED")throw new Error("入力は保持されています。別タブで管理画面のセキュリティを開き、二要素認証を済ませてください。");
  }
  throwIfAuthError(response);
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    if(response.status>=500)throw new SaveResultUnknownError(apiErrorMessage(body,response.status));
    throw new Error(apiErrorMessage(body,response.status));
  }
  return readApiJson<T>(response);
}

export async function fetchDemoSitesFromApi(): Promise<DemoSite[]> {
  const sites:DemoSite[]=[];let total:number|null=null;
  for(let offset=0;offset<100000;offset++){
    const page=await parseJson<{sites:DemoSite[];total:number}>(await browserApiFetch('/api/demo-sites?offset='+offset,{cache:'no-store'}));
    if(!Number.isInteger(page.total)||page.total<0||page.sites.length>1||(total!==null&&total!==page.total))throw new Error('店舗一覧が更新されました。再読み込みしてください。');
    total=page.total;
    if(page.sites.some(site=>sites.some(existing=>existing.id===site.id)))throw new Error('店舗一覧の取得が重複しました。再読み込みしてください。');
    sites.push(...page.sites);
    if(sites.length===total)return sites;
    if(!page.sites.length)throw new Error('店舗一覧を最後まで取得できませんでした。');
  }
  throw new Error('店舗一覧の取得上限を超えました。');
}

export async function fetchDemoSiteSummariesFromApi():Promise<DemoSite[]>{
 const sites:DemoSite[]=[];let total:number|null=null;
 for(let offset=0;offset<100000;){
  const page=await parseJson<{sites:DemoSite[];total:number}>(await browserApiFetch('/api/demo-sites?summary=1&offset='+offset,{cache:'no-store'}));
  if(!Number.isInteger(page.total)||page.total<0||(total!==null&&page.total!==total)||page.sites.length>100)throw new Error('店舗一覧が更新されました。再読み込みしてください。');
  total=page.total;
  if(page.sites.some(site=>site.content!==undefined||site.contentLoaded!==false||sites.some(old=>old.id===site.id)))throw new Error('店舗一覧の応答を確認できません。');
  if(new Set(page.sites.map(site=>site.id)).size!==page.sites.length)throw new Error('店舗一覧が重複しています。');
  sites.push(...page.sites);offset=sites.length;if(offset===total)return sites;if(!page.sites.length)throw new Error('店舗一覧を最後まで取得できません。');
 }
 throw new Error('店舗一覧の取得上限を超えました。');
}

export async function fetchDemoSiteBySlugFromApi(slug: string): Promise<DemoSite | null> {
  const response = await browserApiFetch(`/api/demo-sites/by-slug/${encodeURIComponent(slug)}`, {
    cache: "no-store",
  });
  throwIfAuthError(response);
  if (response.status === 404) return null;
  return parseJson(response);
}

export async function createDemoSiteViaApi(site: DemoSite): Promise<DemoSite> {
  const response=await browserApiFetch("/api/demo-sites",{method:"POST",headers:{"Content-Type":"application/json"},body:serializeSaveBody(site)});
  if(response.status===409){
    const existing=await fetchDemoSiteBySlugFromApi(site.storeSlug);
    if(existing?.id===site.id && existing.siteContractStatus==="demo")return existing;
  }
  return parseJson(response);
}

export async function updateDemoSiteViaApi(site: DemoSite,base?:DemoSite): Promise<DemoSite> {
  if(site.contentLoaded===false)throw new Error("一覧情報だけでは保存できません。編集画面を読み込んでください。");
  const payload=compactSiteSave(site,base),start=performance.now();let observed:Response|undefined;
  const report=(reconciled:boolean,outcome:'confirmed'|'rejected'|'unknown'='confirmed')=>{if(process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY==='true'){const phases=Object.fromEntries((observed?.headers.get('Server-Timing')??'').split(',').flatMap(part=>{const match=/^\s*([a-z_]+);dur=([0-9.]+)\s*$/.exec(part);return match?[[match[1],Number(match[2])]]:[]}));console.info('[operator-save-performance]',{elapsedMs:Math.round(performance.now()-start),requestBytes:new TextEncoder().encode(JSON.stringify(payload)).byteLength,responseBytes:Number(observed?.headers.get('X-SAKUPAGE-Response-Bytes')??0),reconciled,outcome,phases});}};
  try { const parsed=await parseJson<unknown>(
    observed=await browserApiFetch(`/api/demo-sites/${encodeURIComponent(site.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: serializeSaveBody(payload),
    })
  ); let saved:DemoSite;try{saved=expandSavedSite(parsed,site);}catch{throw new SaveResultUnknownError();}if(!isConfirmedSiteSave(site,saved))throw new SaveResultUnknownError();report(false);return saved; } catch(error) {
    if(!(error instanceof SaveResultUnknownError)){report(false,'rejected');throw error;}
    try {
      const fresh=await parseJson<DemoSite>(await browserApiFetch('/api/demo-sites/'+encodeURIComponent(site.id),{cache:'no-store'}));
      if (isConfirmedSiteSave(site,fresh)){report(true);return fresh;}
    } catch { /* No read result means uncertainty, never permission to repeat a write. */ }
    report(false,'unknown');throw error;
  }
}

export function isConfirmedSiteSave(expected:DemoSite,fresh:DemoSite):boolean {
  if(!fresh||typeof fresh!=="object")return false;
  const canonical=(value:unknown):string=>JSON.stringify(value,(_key,item)=>item && typeof item==='object' && !Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
  const keys=['storeName','storeSlug','templateId','businessType','sourceUrl','prospectName','contactPersonName','email','address','phone','salesStatus','salesMemo','content'] as const;
  return fresh.id===expected.id && Boolean(fresh.contentRevision) && fresh.contentRevision!==expected.contentRevision && keys.every(key=>canonical(fresh[key])===canonical(expected[key]));
}

export async function deleteDemoSiteViaApi(id: string): Promise<void> {
  await parseJson(
    await browserApiFetch(`/api/demo-sites/${encodeURIComponent(id)}`, { method: "DELETE" })
  );
}

export async function updateDemoSiteContentViaApi(
  slug: string,
  patch: Partial<DemoSiteContent>,
  revision:string|null
): Promise<DemoSite> {
  return parseJson(
    await browserApiFetch(`/api/demo-sites/by-slug/${encodeURIComponent(slug)}/content`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: serializeSaveBody({patch,revision}),
    })
  );
}

export async function fetchCustomersFromApi(): Promise<CustomerAccount[]> {
  return parseJson(await browserApiFetch("/api/customers", { cache: "no-store" }));
}

export async function upsertCustomerViaApi(
  customer: CustomerAccount,
  initialPassword?: string
): Promise<CustomerAccount> {
  if (initialPassword) {
    return parseJson(
      await browserApiFetch(`/api/customers/${encodeURIComponent(customer.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...customer, initialPassword }),
      })
    );
  }

  return parseJson(
    await browserApiFetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(customer),
    })
  );
}

export async function deleteCustomerViaApi(id: string): Promise<void> {
  await parseJson(
    await browserApiFetch(`/api/customers/${encodeURIComponent(id)}`, { method: "DELETE" })
  );
}

export type PublicSiteApiResponse = {
  resolution: PublicStoreResolution;
  visible: boolean;
};

/** API レスポンスを { resolution, visible } 形式に正規化する */
export function normalizePublicSiteApiResponse(body: unknown): PublicSiteApiResponse {
  if (!body || typeof body !== "object") {
    throw new Error("Invalid public site API response");
  }

  const record = body as Record<string, unknown>;

  if (isPublicStoreResolution(record.resolution)) {
    return {
      resolution: record.resolution,
      visible: record.visible === true,
    };
  }

  // 旧形式: { status: "not_found" } がトップレベルに来るケース
  if (isPublicStoreResolution(record)) {
    return {
      resolution: record,
      visible: record.status === "found",
    };
  }

  throw new Error("Public site API response missing resolution");
}

export async function fetchPublicSiteResolution(
  slug: string
): Promise<PublicSiteApiResponse> {
  const response = await browserApiFetch(`/api/public/sites/${encodeURIComponent(slug)}`, {
    cache: "no-store",
  });
  const body = await parseJson<unknown>(response);
  return normalizePublicSiteApiResponse(body);
}
