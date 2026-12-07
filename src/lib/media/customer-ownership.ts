import 'server-only';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {assertMediaOwnership} from './ownership';
import {isolatedEditingMediaEnabled} from './isolated-editor-service';
import type {ProductLibraryState} from './product-library';

export async function assertCustomerMedia(content:unknown,site:string){
 let ready:Promise<Set<string>>|undefined;
 await assertMediaOwnership(content,site,async id=>{
  ready??=readReady();
  return (await ready).has(id);
 });
 async function readReady(){
  const db=createAdminDbClient();
  if(isolatedEditingMediaEnabled(site)){
   const result=await db.from('hp_product_image_catalog').select('document').eq('site_id',site).maybeSingle();
   if(result.error)throw Error('MEDIA_CATALOG_UNAVAILABLE');
   const catalog=result.data?.document as ProductLibraryState|undefined;
   return new Set(catalog?.images.filter(image=>image.state==='ready').flatMap(image=>image.variants.map(variant=>variant.id)));
  }
  const {data,error}=await db.from('media_metadata').select('state').eq('site_id',site).maybeSingle();
  if(error)throw Error('MEDIA_METADATA_UNAVAILABLE');
  const state=data?.state as {assets?:{id:string;state:string;site:string}[]}|undefined;
  return new Set(state?.assets?.filter(asset=>asset.site===site&&asset.state==='ready').map(asset=>asset.id));
 }
}
