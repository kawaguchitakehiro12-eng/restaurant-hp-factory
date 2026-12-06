import {verifyControl} from './control-auth';
import type {R2Binding} from './r2';

type Buckets={images:R2Binding;policies:R2Binding;backups?:R2Binding};

/** A signed read-only check for three distinct, scoped Preview buckets. */
export async function r2Readiness(request:Request,buckets:Buckets,scope:string|undefined,secret:string){
 const response=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='GET'||request.body||!await verifyControl(request,new Uint8Array(),secret))return response(403);
 if(!scope||!/^sakupage-preview-[a-z0-9-]{1,60}$/.test(scope)||!buckets.backups)return response(503);
 try{
  const markers=await Promise.all(Object.entries(buckets).map(async([role,bucket])=>{
   const object=await bucket.get('readiness/'+scope+'.json');
   if(!object||typeof object.size!=='number'||!Number.isSafeInteger(object.size)||object.size<2||object.size>512)return false;
   const bytes=await object.arrayBuffer();
   if(bytes.byteLength!==object.size)return false;
   const marker=JSON.parse(new TextDecoder().decode(bytes));
   return marker?.scope===scope&&marker.role===role&&marker.testOnly===true&&Object.keys(marker).length===3;
  }));
  return response(markers.length===3&&markers.every(Boolean)?204:503);
 }catch{return response(503);}
}
