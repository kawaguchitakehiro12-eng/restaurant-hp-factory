import 'server-only';
import {customerPublicationPreviewEnabled,ledgerPreviewEnabled,publishedVersionPreviewEnabled} from '@/lib/service-ledger/config';
import {productPublicationIssues} from './hp-product';
import {createAdminDbClient} from '@/lib/supabase/admin';
import type {DemoSite} from '@/types/demo';
import {isPublicSiteVisible} from './site-visibility';

type Contract={state:string;customer_id:string;ended_on:string|null};
const jstDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'});
export function contractAllowsPublicSite(contract:Contract|null,customerId:string|undefined,now:Date){
 return Boolean(contract&&customerId&&contract.customer_id===customerId&&
  (contract.state==='active'||contract.state==='cancellation_requested')&&
  (contract.ended_on===null||(/^\d{4}-\d{2}-\d{2}$/.test(contract.ended_on)&&jstDate.format(now)<=contract.ended_on)));
}

/** Transitional isolated Preview gate. Existing public rendering is unchanged by default. */
export async function canServePublishedStore(site:DemoSite){
 if(!isPublicSiteVisible(site))return false;
 if(customerPublicationPreviewEnabled(site.id)&&!publishedVersionPreviewEnabled(site.id)&&(!site.content||productPublicationIssues(site.storeName,site.content).length))return false;
 if(!ledgerPreviewEnabled()||process.env.SALES_PUBLIC_CONTRACT_GATE_ENABLED!=='true'||!/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(site.id))return true;
 try{
  const {data,error}=await createAdminDbClient().from('sales_contracts').select('state,customer_id,ended_on')
   .eq('site_id',site.id).neq('state','pending').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle();
  return !error&&contractAllowsPublicSite(data,site.customerId??undefined,new Date());
 }catch{return false;}
}

/** Resolve the exact saved publication after checking current visibility and contract. */
export async function readPublicSite(site:DemoSite):Promise<DemoSite|null>{
 if(!isPublicSiteVisible(site))return null;
 if(!publishedVersionPreviewEnabled(site.id))return await canServePublishedStore(site)?site:null;
 const [allowed,{data,error}]=await Promise.all([
  canServePublishedStore(site),
  createAdminDbClient().from("hp_published_versions")
   .select("customer_id,store_name,template_id,template_type,content,source_revision")
   .eq("site_id",site.id).maybeSingle(),
 ]);
 if(!allowed)return null;
 if(error)throw new Error("Public version unavailable");
 if(!data||data.customer_id!==site.customerId||!data.content||productPublicationIssues(data.store_name,data.content).length)return null;
 return {...site,storeName:data.store_name,templateId:data.template_id,templateType:data.template_type,
  content:data.content,contentRevision:data.source_revision};
}
