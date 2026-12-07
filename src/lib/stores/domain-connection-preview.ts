import 'server-only';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';

const syntheticSite=/^synthetic-[a-zA-Z0-9_-]{1,90}$/;
export const previewComDomain=(value:unknown):value is string=>typeof value==='string'&&
 /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.com$/.test(value)&&!value.startsWith('xn--');
export function domainConnectionPreviewEnabled(){
 return ledgerPreviewEnabled()&&process.env.SALES_PUBLIC_CONTRACT_GATE_ENABLED==='true'&&
  process.env.SALES_DOMAIN_CONNECTION_ENABLED==='true';
}

export async function verifiedDomainRoute(input:{siteId:string}|{domain:string}){
 if(!domainConnectionPreviewEnabled())return null;
 if('siteId' in input?!syntheticSite.test(input.siteId):!previewComDomain(input.domain))return null;
 const {data,error}=await createAdminDbClient().rpc('sales_public_domain_connection_v1',{
  p_site:'siteId' in input?input.siteId:null,p_domain:'domain' in input?input.domain:null,
 });
 if(error)throw Error('DOMAIN_CONNECTION_UNAVAILABLE');
 if(!data||!syntheticSite.test(data.siteId)||!previewComDomain(data.domain)||
  typeof data.slug!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug))return null;
 if('siteId' in input?data.siteId!==input.siteId:data.domain!==input.domain)return null;
 return {siteId:data.siteId as string,domain:data.domain,slug:data.slug as string};
}

/** Only the configured application host or the active domain's own store may serve its content. */
export function isCustomDomainRoutingHost(host:unknown){
 if(!domainConnectionPreviewEnabled()||!previewComDomain(host))return false;
 try{return new URL(process.env.NEXT_PUBLIC_APP_URL??'').hostname!==host;}
 catch{return true;}
}
export async function domainHostAllowsSite(host:string|null,site:{id:string;storeSlug:string}){
 if(!isCustomDomainRoutingHost(host))return true;
 const binding=await verifiedDomainRoute({domain:host!}).catch(()=>null);
 return binding?.siteId===site.id&&binding.slug===site.storeSlug;
}
