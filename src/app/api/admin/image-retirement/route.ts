import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {editingMediaSite,isolatedEditingMediaEnabled} from '@/lib/media/isolated-editor-service';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(body:unknown,status:number)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 if(process.env.MEDIA_EDITOR_RETIREMENT_ENABLED!=='true'||!isolatedEditingMediaEnabled(editingMediaSite)){
  return reply({state:'disabled'},503);
 }
 try{
  const {imageId,...extra}=await readOperatorJson(request,160);
  if(Object.keys(extra).length||!supportUuid(imageId))return reply({state:'invalid'},400);
  const {db,user}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('hp_image_request_retirement_v1',{
   p_actor:user.id,p_site:editingMediaSite,p_image:imageId,
  });
  if(error){
   if(error.code==='PT409')return reply({state:'referenced'},409);
   if(error.code==='PT404')return reply({state:'missing'},404);
   if(error.code==='42501')return reply({state:'forbidden'},403);
   return reply({state:'unconfirmed'},503);
  }
  return data===true?reply({state:'reserved',testOnly:true},200):reply({state:'unconfirmed'},503);
 }catch(error){
  return reply({state:'unconfirmed'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);
 }
}

export async function GET(){
 if(process.env.MEDIA_EDITOR_RETIREMENT_ENABLED!=='true'||!isolatedEditingMediaEnabled(editingMediaSite)){
  return reply({state:'disabled'},503);
 }
 try{
  const {db}=await requireFreshLedgerOwner();
  const [catalog,reservations]=await Promise.all([
   db.from('hp_product_image_catalog').select('document').eq('site_id',editingMediaSite).maybeSingle(),
   db.from('hp_image_retirement_requests_v1').select('image_id').eq('site_id',editingMediaSite),
  ]);
  if(catalog.error||reservations.error)return reply({state:'unconfirmed'},503);
  const images=catalog.data?.document?.images??[];
  if(!Array.isArray(images)||images.length>500)return reply({state:'unconfirmed'},503);
  const reserved=new Set(reservations.data.map(row=>row.image_id));
  const list=images.flatMap(image=>{
   if(image.state!=='ready'||!supportUuid(image.id)||!Array.isArray(image.variants))return [];
   const variant=image.variants.find((v:{name?:string})=>v?.name==='thumb');
   if(!supportUuid(variant?.id))return [];
   return [{id:image.id,thumbnailId:variant.id,reserved:reserved.has(image.id)}];
  });
  return reply({state:'ready',images:list,testOnly:true},200);
 }catch(error){
  return reply({state:'unconfirmed'},error instanceof CustomerAccessError?error.status:503);
 }
}
