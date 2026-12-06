import {guestSupportPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {CustomerAccessError} from '@/lib/customer/server';

export async function GET(_request:Request,{params}:{params:Promise<{id:string;picture:string}>}){
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 const empty=(status:number)=>new Response(null,{headers,status});
 const {id,picture}=await params;
 if(!guestSupportPreviewEnabled()||!supportUuid(id)||!(/^[123]$/).test(picture))return empty(404);
 try{
  const {user,db}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_guest_support_owner_v1',{p_actor:user.id,p_id:id,p_picture:Number(picture)});
  if(error)return empty(503);
  if(data===null)return empty(404);
  if(typeof data!=='string'||data.length>200_000||!/^UklGR[A-Za-z0-9+/]+={0,2}$/.test(data))return empty(503);
  const bytes=Uint8Array.from(Buffer.from(data,'base64'));
  return new Response(bytes,{headers:{...headers,'Content-Type':'image/webp','Content-Disposition':'attachment; filename="support-image.webp"'}});
 }catch(error){return empty(error instanceof CustomerAccessError?error.status:503);}
}
