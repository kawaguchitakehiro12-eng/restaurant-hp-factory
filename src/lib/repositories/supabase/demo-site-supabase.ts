import {hpContentV3Enabled,ledgerPreviewEnabled,publishedVersionPreviewEnabled} from '@/lib/service-ledger/config';
import {sameSaveValue} from '@/lib/data/site-save-transport';
import {operatorDeltaEnabled,operatorDeltaArguments,operatorReceiptRow} from './operator-delta-save';
import { createAdminDbClient } from "@/lib/supabase/admin";
import type { DemoSiteRepository } from "@/lib/repositories/types";
import {
  demoSiteToRow,
  extractContentFromRow,
  mergeContentPatch,
  rowToDemoSite,
  type DemoSiteWithContentRow,
} from "@/lib/repositories/supabase/mappers";
import { extractPhotosFromContent } from "@/lib/repositories/supabase/photo-sync";
import type { DemoSite } from "@/types/demo";
import type { DemoSiteContent } from "@/types/demo-content";
import { ensureDemoContent } from "@/types/demo-content";
import { todayIso } from "@/lib/admin/form-utils";
import {evaluatePublishQuality} from "@/lib/admin/publish-quality-check";
import {contractHasEnded} from '@/lib/operations/visibility';
import {effectiveContractEnded} from '@/lib/service-ledger/lifecycle';

function unconfirmedSave():never{throw new Error('保存後の内容を確認できません。再読み込みで保存結果を確認してください。自動再試行はしていません。');}
const SITE_SELECT = "*, store_content(content, site_id, updated_at)";

const SUMMARY_SELECT = "*, store_content(content:operator_quality_content_v1, updated_at)";

export function createSupabaseDemoSiteRepository(): DemoSiteRepository {
  const db = () => createAdminDbClient();

  async function rowToSite(row: DemoSiteWithContentRow, ended?: boolean): Promise<DemoSite> {
    const site={...rowToDemoSite(row, extractContentFromRow(row)),contentRevision:(Array.isArray(row.store_content)?row.store_content[0]:row.store_content)?.updated_at??null};
    return (ended ?? await contractHasEnded(row.id))?{...site,publishStatus:'suspended',siteContractStatus:'suspended'}:site;
  }

  async function syncPhotos(siteId: string, content: DemoSiteContent): Promise<void> {
    const client = db();
    const {error:deleteError}=await client.from("photos").delete().eq("site_id", siteId);
    if(deleteError)throw deleteError;
    const photos = extractPhotosFromContent(siteId, content);
    if (photos.length > 0) {
      const { error } = await client.from("photos").insert(photos);
      if (error) throw error;
    }
  }

  async function upsertContent(siteId: string, content: DemoSiteContent): Promise<void> {
    const client = db();
    const { error } = await client.from("store_content").upsert({
      site_id: siteId,
      content: ensureDemoContent(content),
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
    await syncPhotos(siteId, content);
  }

  return {
    async listPage(offset,summary=false) {
      const embedContracts=summary&&ledgerPreviewEnabled();
      const page = (projection: string) => {
        const select=embedContracts?projection+', sales_contracts!sales_contracts_site_id_fkey(state,ended_on)':projection;
        const query=db().from('demo_sites').select(select,{count:'exact'}).order('created_at',{ascending:false}).order('id').range(offset,offset+(summary?99:0));
        return embedContracts?query.order('created_at',{ascending:false,referencedTable:'sales_contracts'}).limit(1,{referencedTable:'sales_contracts'}):query;
      };
      let {data,error,count}=await page(summary?SUMMARY_SELECT:SITE_SELECT);
      let projected=summary;
      // During rolling deploys, older schemas still support the complete score.
      if(summary && error?.code==='42703'){
        ({data,error,count}=await page(SITE_SELECT));
        projected=false;
      }
      if(error)throw error;
      if(count===null)throw new Error('店舗一覧の件数を確認できません。');
      const rows=data as unknown as (DemoSiteWithContentRow & {sales_contracts?:{state:string;ended_on:string|null}[]})[];
      const now=Date.now();
      const sites=await Promise.all(rows.map(row=>{
        if(!embedContracts)return rowToSite(row);
        if(!Array.isArray(row.sales_contracts)||row.sales_contracts.length>1)throw Error('LEDGER_AVAILABILITY_UNKNOWN');
        const contract=row.sales_contracts[0];
        return rowToSite(row,Boolean(contract&&(contract.state==='pending'||effectiveContractEnded(contract,now))));
      }));
      return {sites:summary?sites.map(site=>{
        const content=site.content;
        // The DB projection includes only fields consumed by scoring. Complete
        // its placeholder rows before the shared renderer resolves samples.
        const qualitySite=projected&&content?{...site,content:{...content,
          menus:content.menus.map(menu=>({...menu,price:'',imageUrl:''})),
          photos:{...content.photos,gallery:content.photos.gallery.map(photo=>({...photo,alt:'',caption:'',sortOrder:0}))},
        }}:site;
        const {score,missingLabels}=evaluatePublishQuality(qualitySite);
        return {...site,content:undefined,contentLoaded:false as const,publishQuality:{score,missingLabels}};
      }):sites,total:count};
    },
    async list() {
      const { data, error } = await db()
        .from("demo_sites")
        .select(SITE_SELECT)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return Promise.all((data as DemoSiteWithContentRow[]).map(row=>rowToSite(row)));
    },

    async findById(id) {
      const { data, error } = await db()
        .from("demo_sites")
        .select(SITE_SELECT)
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return rowToSite(data as DemoSiteWithContentRow);
    },

    async findBySlug(slug, options) {
      const scopedSite=process.env.SALES_PUBLISHED_VERSIONS_SITE_ID;
      if(options?.preferPublishedVersion && scopedSite && publishedVersionPreviewEnabled(scopedSite)){
        const metadata=await db().from("demo_sites").select("*").ilike("store_slug",slug).maybeSingle();
        if(metadata.error)throw metadata.error;
        if(!metadata.data)return null;
        if(metadata.data.id===scopedSite)return rowToSite(metadata.data as DemoSiteWithContentRow);
      }
      const { data, error } = await db()
        .from("demo_sites")
        .select(SITE_SELECT)
        .ilike("store_slug", slug)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return rowToSite(data as DemoSiteWithContentRow);
    },

    async create(site) {
      if(process.env.NODE_ENV==="production"&&process.env.OPERATOR_ATOMIC_WRITES_ENABLED!=="true")throw new Error("Production operator saves require the approved atomic-save RPC.");
      if(process.env.OPERATOR_ATOMIC_WRITES_ENABLED==="true"){
        const {error}=await db().rpc("save_operator_demo_v1",{p_site:demoSiteToRow(site),p_content:site.content?ensureDemoContent(site.content):null,p_photos:site.content?extractPhotosFromContent(site.id,site.content):null,p_create:true,p_expected_updated_at:null});
        if(error)throw error;return (await this.findById(site.id))??unconfirmedSave();
      }
      const row = demoSiteToRow(site);
      const { error: siteError } = await db().from("demo_sites").insert(row);
      if (siteError) throw siteError;
      if (site.content) {
        await upsertContent(site.id, site.content);
      }
      return (await this.findById(site.id)) ?? unconfirmedSave();
    },

    async update(site,options) {
      if(site.contentLoaded===false)throw new Error("一覧情報だけでは保存できません。編集内容を読み込んでください。");
      if(process.env.NODE_ENV==="production"&&process.env.OPERATOR_ATOMIC_WRITES_ENABLED!=="true")throw new Error("Production operator saves require the approved atomic-save RPC.");
      const useProductSave=hpContentV3Enabled(site.id);
      if(useProductSave&&!options?.previous)throw Error("A verified content revision is required.");
      if((operatorDeltaEnabled()||useProductSave)&&options?.previous){
        const args=operatorDeltaArguments(site,options.previous),start=performance.now();
        const requestBytes=new TextEncoder().encode(JSON.stringify(args)).byteLength;
        const invoke=async()=>{try{if(useProductSave){if(!options.verifiedActorId)throw Error('Verified operator identity required');return await db().rpc('save_hp_content_delta_v3',{...args,p_actor:options.verifiedActorId});}return await db().rpc('save_operator_demo_delta_v2',args);}finally{options.onTiming?.('rpc',performance.now()-start);}};
        const {data,error}=await invoke();
        options.onTransfer?.(requestBytes,new TextEncoder().encode(JSON.stringify(data??null)).byteLength);
        if(error)throw error;
        const verify=performance.now();try{return await rowToSite(operatorReceiptRow(data,site));}finally{options.onTiming?.('verify_receipt',performance.now()-verify);}
      }
      if(process.env.OPERATOR_ATOMIC_WRITES_ENABLED==="true"){
        const same=options?.previous?.id===site.id && options.previous.contentRevision===site.contentRevision && sameSaveValue(site.content,options.previous.content);
        const start=performance.now();const {error}=await db().rpc("save_operator_demo_v1",{p_site:demoSiteToRow(site),p_content:site.content&&!same?ensureDemoContent(site.content):null,p_photos:site.content&&!same?extractPhotosFromContent(site.id,site.content):null,p_create:false,p_expected_updated_at:site.contentRevision??null});
        options?.onTiming?.('rpc',performance.now()-start);if(error)throw error;
        const read=performance.now();try{return (await this.findById(site.id))??unconfirmedSave();}finally{options?.onTiming?.('readback',performance.now()-read);}
      }
      const row = demoSiteToRow(site);
      const { error } = await db().from("demo_sites").update(row).eq("id", site.id);
      if (error) throw error;
      if (site.content) {
        await upsertContent(site.id, site.content);
      }
      return (await this.findById(site.id)) ?? unconfirmedSave();
    },

    async updateContent(slug, patch) {
      const current = await this.findBySlug(slug);
      if (!current) return null;

      const merged = mergeContentPatch(ensureDemoContent(current.content), patch);
      const updated: DemoSite = {
        ...current,
        content: merged,
        lastUpdatedAt: todayIso(),
      };

      return this.update(updated);
    },

    async delete(id) {
      const { error } = await db().from("demo_sites").delete().eq("id", id);
      if (error) throw error;
    },

    async seedIfEmpty(sites) {
      const { count, error } = await db()
        .from("demo_sites")
        .select("id", { count: "exact", head: true });
      if (error) throw error;
      if ((count ?? 0) > 0) return;

      for (const site of sites) {
        await this.create(site);
      }
    },
  };
}
