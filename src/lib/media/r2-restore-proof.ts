import {verifyControl} from './control-auth';
import type {R2Binding} from './r2';

/** Read-only proof for a pre-seeded isolated image and a copy in the separate backup bucket. */
export async function r2RestoreProof(request:Request,images:R2Binding,backups:R2Binding|undefined,scope:string|undefined,secret:string){
 const headers={'Cache-Control':'private, no-store'};
 const empty=(status:number)=>new Response(null,{status,headers});
 if(request.method!=='GET'||request.body||!await verifyControl(request,new Uint8Array(),secret))return empty(403);
 const path=/^\/internal\/r2-restore-proof\/(synthetic-[a-zA-Z0-9_-]{1,90})\/([a-zA-Z0-9_-]{1,100})\/([a-f0-9]{64})$/.exec(new URL(request.url).pathname);
 if(!path)return empty(404);
 if(!scope||!/^sakupage-preview-[a-z0-9-]{1,60}$/.test(scope)||!backups||backups===images)return empty(503);
 const [,site,variant,expected]=path,key='sites/'+site+'/'+variant+'.webp';
 try{
  const [source,copy]=await Promise.all([images.get(key),backups.get('restore-fixtures/'+scope+'/'+key)]);
  if(!source||!copy)return empty(404);
  if(!source.etag||typeof source.size!=='number'||!Number.isSafeInteger(source.size)||
   source.size<12||source.size>500_000||copy.size!==source.size)return empty(409);
  const [original,backup]=await Promise.all([source.arrayBuffer(),copy.arrayBuffer()]);
  if(original.byteLength!==source.size||backup.byteLength!==source.size)return empty(409);
  const header=new TextDecoder().decode(original.slice(0,12));
  if(!header.startsWith('RIFF')||!header.endsWith('WEBP'))return empty(409);
  const hashes=await Promise.all([original,backup].map(async bytes=>{
   const hash=await crypto.subtle.digest('SHA-256',bytes);
   return Array.from(new Uint8Array(hash),value=>value.toString(16).padStart(2,'0')).join('');
  }));
  if(hashes[0]!==expected||hashes[1]!==expected)return empty(409);
  return Response.json({verified:true,bytes:source.size,physicalDeletionAuthorized:false},{headers});
 }catch{return empty(503);}
}
