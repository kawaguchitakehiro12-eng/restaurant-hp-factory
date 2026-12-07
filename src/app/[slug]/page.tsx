import {publicEditingMediaLinks} from '@/lib/media/public-editor-media';
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { getDemoSiteRepository } from "@/lib/repositories";
import { readPublicSite } from "@/lib/stores/public-contract-gate";
import { resolveDemoStore } from "@/lib/stores/demo-content-resolver";
import { PublicStoreView } from "@/components/public/PublicStoreView";
import { domainHostAllowsSite,verifiedDomainRoute } from "@/lib/stores/domain-connection-preview";
export const dynamic="force-dynamic";
type Props={params:Promise<{slug:string}>};
const visibleSite=cache(async (slug:string)=>{const site=await getDemoSiteRepository().findBySlug(slug,{preferPublishedVersion:true});const published=site&&await readPublicSite(site);if(!published||!await domainHostAllowsSite((await headers()).get('host'),published))notFound();return published;});
export async function generateMetadata({params}:Props):Promise<Metadata>{const site=await visibleSite((await params).slug);return {title:site.storeName,description:site.content?.basicInfo.concept,robots:{index:true,follow:true}};}
export default async function Page({params}:Props){
 const {slug}=await params,site=await visibleSite(slug);
 const connection=await verifiedDomainRoute({siteId:site.id}).catch(()=>null);
 if(connection?.slug===site.storeSlug&&(await headers()).get('host')!==connection.domain)redirect('https://'+connection.domain+'/');
 return <PublicStoreView isDemo={false} resolution={publicEditingMediaLinks({status:"found" as const,...resolveDemoStore(site)},site.id,site.storeSlug)} canonicalPath={'/'+encodeURIComponent(slug)} />;
}
