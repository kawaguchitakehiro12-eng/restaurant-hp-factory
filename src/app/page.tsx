import type { Metadata } from "next";
import {headers} from "next/headers";
import {cache} from "react";
import {notFound,redirect} from "next/navigation";
import { StaticStorePage } from "@/components/public/StaticStorePage";
import { getStoreBySlug } from "@/data/stores";
import { isPublished } from "@/lib/stores/helpers";
import {domainConnectionPreviewEnabled,previewComDomain,stage5QaDomain,verifiedDomainRoute} from "@/lib/stores/domain-connection-preview";
import {readPublicSite} from "@/lib/stores/public-contract-gate";
import {getDemoSiteRepository} from "@/lib/repositories";
import {PublicStoreView} from "@/components/public/PublicStoreView";
import {resolveDemoStore} from "@/lib/stores/demo-content-resolver";
import {publicEditingMediaLinks} from "@/lib/media/public-editor-media";
import {
  buildStoreSeoMetadata,
  buildStoreMetaDescription,
  DEFAULT_PUBLIC_METADATA,
  resolveSiteBaseUrl,
  storeRecordToSeoInput,
} from "@/lib/stores/store-seo";

const SLUG = "shogetsu";
function isProviderPreview(){
 return process.env.VERCEL_ENV==="preview" &&
  ["verify/stripe-payments-sandbox-20261202","verify/mail-delivery-20261204","verify/integrated-service-20261206"].includes(process.env.VERCEL_GIT_COMMIT_REF??"");
}
const customDomainSite=cache(async ()=>{
 const host=(await headers()).get('host');
 if(!host)return null;
 const stage5Qa=host===stage5QaDomain;
 if(!stage5Qa&&(!domainConnectionPreviewEnabled()||!previewComDomain(host)))return null;
 const primary=process.env.NEXT_PUBLIC_APP_URL;
 if(!stage5Qa&&primary&&new URL(primary).hostname===host)return null;
 const binding=await verifiedDomainRoute({domain:host}).catch(()=>null);
 if(!binding)notFound();
 const site=await getDemoSiteRepository().findBySlug(binding.slug,stage5Qa?{preferPublishedVersion:true}:undefined);
 if(!site||site.id!==binding.siteId)notFound();
 const published=await readPublicSite(site);
 if(!published)notFound();
 return published;
});

export async function generateMetadata(): Promise<Metadata> {
  const custom=await customDomainSite();
  if(custom){
    const {store}=resolveDemoStore(custom);
    return {title:store.name,description:buildStoreMetaDescription(storeRecordToSeoInput(store)),robots:{index:false,follow:false}};
  }
  if(isProviderPreview())return {title:"SAKUPAGE 運営",robots:{index:false,follow:false}};
  const store = getStoreBySlug(SLUG);
  if (!store || !isPublished(store)) return DEFAULT_PUBLIC_METADATA;

  const baseUrl = await resolveSiteBaseUrl();
  return buildStoreSeoMetadata(
    storeRecordToSeoInput(store, { canonicalPath: "/" }),
    baseUrl
  );
}

export default async function Home() {
  const custom=await customDomainSite();
  if(custom)return <PublicStoreView isDemo={false} resolution={publicEditingMediaLinks({status:"found" as const,...resolveDemoStore(custom)},custom.id,custom.storeSlug)} canonicalPath="/" />;
  if(isProviderPreview())redirect("/admin");
  return <StaticStorePage slug={SLUG} />;
}
