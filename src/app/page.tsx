import type { Metadata } from "next";
import {headers} from "next/headers";
import {notFound} from "next/navigation";
import { StaticStorePage } from "@/components/public/StaticStorePage";
import { getStoreBySlug } from "@/data/stores";
import { isPublished } from "@/lib/stores/helpers";
import {domainConnectionPreviewEnabled,previewComDomain,verifiedDomainRoute} from "@/lib/stores/domain-connection-preview";
import {canServePublishedStore} from "@/lib/stores/public-contract-gate";
import {getDemoSiteRepository} from "@/lib/repositories";
import {PublicStoreView} from "@/components/public/PublicStoreView";
import {resolveDemoStore} from "@/lib/stores/demo-content-resolver";
import {
  buildStoreSeoMetadata,
  DEFAULT_PUBLIC_METADATA,
  resolveSiteBaseUrl,
  storeRecordToSeoInput,
} from "@/lib/stores/store-seo";

const SLUG = "shogetsu";
async function customDomainSite(){
 if(!domainConnectionPreviewEnabled())return null;
 const host=(await headers()).get('host');
 if(!previewComDomain(host))return null;
 const primary=process.env.NEXT_PUBLIC_APP_URL;
 if(primary&&new URL(primary).hostname===host)return null;
 const binding=await verifiedDomainRoute({domain:host}).catch(()=>null);
 if(!binding)notFound();
 const site=await getDemoSiteRepository().findBySlug(binding.slug);
 if(!site||site.id!==binding.siteId||!await canServePublishedStore(site))notFound();
 return site;
}

export async function generateMetadata(): Promise<Metadata> {
  const custom=await customDomainSite();
  if(custom)return {title:custom.storeName,robots:{index:false,follow:false}};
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
  if(custom)return <PublicStoreView isDemo={false} resolution={{status:"found",...resolveDemoStore(custom)}} canonicalPath="/" />;
  return <StaticStorePage slug={SLUG} />;
}
