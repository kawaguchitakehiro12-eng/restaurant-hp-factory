import {domainHostAllowsSite} from '@/lib/stores/domain-connection-preview';
import 'server-only';
import type {VariantName} from './product-variants';
import {mediaReference} from './reference';
import {isolatedEditingMediaEnabled,readIsolatedEditingMediaBytes} from './isolated-editor-service';
import {readPublicSite} from '@/lib/stores/public-contract-gate';
import {getDemoSiteRepository} from '@/lib/repositories';
import {resolvePublicStoreBySlug} from '@/lib/stores/demo-to-store';

const assetId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const privateEditorOrigin=/^https:\/\/sakupage-media-editor-qa[.][a-z0-9-]+[.]workers[.]dev\/v1\//;
export function isolatedPublicMediaEnabled(site:string){
 return isolatedEditingMediaEnabled(site)&&process.env.MEDIA_EDITOR_PUBLIC_ENABLED==='true';
}
function transform<T>(value:T,replace:(input:string)=>string):T{
 if(typeof value==='string')return replace(value) as T;
 if(Array.isArray(value))return value.map(item=>transform(item,replace)) as T;
 if(value&&typeof value==='object')return Object.fromEntries(
  Object.entries(value).map(([key,item])=>[key,transform(item,replace)]),
 ) as T;
 return value;
}

/** Independent of the media origin setting, so disabling the Worker does not expose drafts. */
export function hasPrivateEditorImage(value:unknown){
 let found=false;
 transform(value,input=>{
  if(privateEditorOrigin.test(input))found=true;
  return input;
 });
 return found;
}

/** Only apply after resolving the sanitized public projection. */
export function publicEditingMediaLinks<T>(value:T,site:string,slug:string):T{
 const enabled=isolatedPublicMediaEnabled(site);
 return transform(value,input=>{
  if(!enabled)return privateEditorOrigin.test(input)?'':input;
  const ref=mediaReference(input);
  if(!ref)return privateEditorOrigin.test(input)?'':input;
  return ref.site===site&&assetId.test(ref.id)
   ?'/api/public/sites/'+encodeURIComponent(slug)+'/images/'+ref.id
   :'';
 });
}

/** The when-rendered endpoint repeats current actor and site authorization. */
export function privateEditingMediaLinks<T>(value:T,site:string,endpoint:string):T{
 if(!isolatedEditingMediaEnabled(site))return value;
 return transform(value,input=>{
  const ref=mediaReference(input);
  if(!ref)return input;
  return ref.site===site&&assetId.test(ref.id)?endpoint+'?asset='+ref.id:'';
 });
}

export async function readPublicEditingMedia(slug:string,id:string,size:VariantName='pc',host:string|null=null){
 if(!assetId.test(id))return null;
 const site=await getDemoSiteRepository().findBySlug(slug,{preferPublishedVersion:true});
 if(!site||!isolatedPublicMediaEnabled(site.id)||!await domainHostAllowsSite(host,site))return null;
 const published=await readPublicSite(site);
 if(!published)return null;
 const resolution=resolvePublicStoreBySlug(slug,[published]);
 if(resolution.status!=='found')return null;
 let referenced=false;
 transform(resolution.store,input=>{
  const ref=mediaReference(input);
  if(ref?.site===site.id&&ref.id===id)referenced=true;
  return input;
 });
 if(!referenced)return null;
 return readIsolatedEditingMediaBytes(site.id,id,size);
}
