import 'server-only';
import {createHash} from 'node:crypto';
import {HttpObjects} from './http-objects';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {DurableProductCatalog} from './product-catalog';
import {ProductImageLibrary,type ProductLibraryState} from './product-library';
import {createProductVariants,type VariantName} from './product-variants';
import {mediaUrl} from './reference';
import {stage3RecontractFixtureId} from '@/lib/service-ledger/config';

export const editingMediaSite='synthetic-hp-customer-qa-20261206';

export function isolatedEditingMediaEnabled(site?:string,env:NodeJS.ProcessEnv=process.env){
 const stage=env.SAKUPAGE_INTEGRATED_STAGE;
 return (stage==='editor-media'||stage==='editor-media-stripe')&&
  env.MEDIA_EDITOR_PREVIEW_ENABLED==='true'&&env.VERCEL_ENV==='preview'&&
  env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
  env.NEXT_PUBLIC_SUPABASE_URL==='https://mesexqltlpybptifwsox.supabase.co'&&
  env.NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED==='isolated-preview'&&
  (!site||site===editingMediaSite||(stage==='editor-media-stripe'&&site===stage3RecontractFixtureId));
}

/** Call only after the route checks its actor and current storefront access. */
export function isolatedEditingMedia(actor:string,site:string){
 if(!isolatedEditingMediaEnabled(site))throw Error('MEDIA_EDITOR_SCOPE');
 const {objects}=isolatedEditingMediaStores(site);
 const db=createAdminDbClient();
 const catalog=new DurableProductCatalog(actor,async args=>await db.rpc('hp_image_catalog_v2',args));
 return {workflow:{
  async upload(requestActor:string,requestSite:string,bytes:Uint8Array,mime:string,logo=false){
   if(requestActor!==actor||requestSite!==site)throw Error('MEDIA_EDITOR_SCOPE');
   const library=new ProductImageLibrary(catalog,objects,async(a,s)=>a===actor&&s===site);
   const image=await library.register(actor,site,await createProductVariants(bytes,mime,{logo}));
   if((await editorRetiredIds(db,site)).has(image.id))throw Error('MEDIA_IMAGE_RETIREMENT_RESERVED');
   const variant=image.variants.find(item=>item.name==='pc');
   if(!variant)throw Error('MEDIA_VARIANT_MISSING');
   return {...variant,format:'webp' as const};
  },
 }};

}

function isolatedEditingMediaStores(site:string){
 if(!isolatedEditingMediaEnabled(site))throw Error('MEDIA_EDITOR_SCOPE');
 const origin=process.env.NEXT_PUBLIC_MEDIA_ORIGIN??'';
 if(!/^https:\/\/sakupage-media-editor-qa\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error('MEDIA_EDITOR_ORIGIN');
 const objects=new HttpObjects(origin,process.env.MEDIA_EDITOR_CONTROL_SECRET??'');
 return {objects};
}

async function editorRetiredIds(db:ReturnType<typeof createAdminDbClient>,site:string){
 // The feature flag gates new requests, not the enforcement of existing ones.
 const {data,error}=await db.from('hp_image_retirement_requests_v1').select('image_id').eq('site_id',site);
 if(error)throw Error('MEDIA_RETIREMENT_UNAVAILABLE');
 return new Set<string>(data.map(row=>row.image_id));
}

async function readyImages(site:string){
 const {objects}=isolatedEditingMediaStores(site);
 const {data,error}=await createAdminDbClient().from('hp_product_image_catalog').select('document').eq('site_id',site).maybeSingle();
 if(error)throw Error('MEDIA_CATALOG_UNAVAILABLE');
 const catalog=data?.document as ProductLibraryState|undefined;
 if(catalog&&!Array.isArray(catalog.images))throw Error('MEDIA_CATALOG_INVALID');
 return {objects,images:catalog?.images.filter(image=>image.state==='ready')??[]};
}

export async function readIsolatedEditingMediaBytes(site:string,id:string,size:VariantName='pc'){
 const {images,objects}=await readyImages(site);
 const image=images.find(row=>row.variants.some(variant=>variant.id===id));
 const asset=image?.variants.find(variant=>variant.name===size);
 if(!asset)return null;
 const bytes=await objects.get(asset.key);
 if(!bytes||bytes.length!==asset.bytes||createHash('sha256').update(bytes).digest('hex')!==asset.hash)throw Error('MEDIA_VERIFY');
 return bytes;
}

export async function isolatedEditingMediaResponse(_actor:string,site:string,request:Request,endpoint:string){
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 const query=new URL(request.url).searchParams;
 if(!query.size){
  const {images}=await readyImages(site);
  const reserved=await editorRetiredIds(createAdminDbClient(),site);
  const previews:Record<string,string>={},library:string[]=[];
  for(const image of images){
   if(reserved.has(image.id))continue;
   for(const variant of image.variants){
    const url=mediaUrl(site,variant.id);
    previews[url]=endpoint+'?asset='+encodeURIComponent(variant.id);
    if(variant.name==='pc')library.push(url);
   }
  }
  return Response.json({previews,library},{headers});
 }
 const id=query.get('asset');
 const thumb=query.get('size')==='thumb';
 if(!id||!(query.size===1&&!query.has('size')||query.size===2&&thumb))return new Response(null,{status:400,headers});
 const bytes=await readIsolatedEditingMediaBytes(site,id,thumb?'thumb':'pc');
 if(!bytes)return new Response(null,{status:404,headers});
 return new Response(new Uint8Array(bytes).buffer,{headers:{...headers,'Content-Type':'image/webp'}});
}
