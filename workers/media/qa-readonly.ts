import {r2Readiness} from '../../src/lib/media/r2-readiness';
import {r2RestoreProof} from '../../src/lib/media/r2-restore-proof';
import type {R2Binding} from '../../src/lib/media/r2';

type Env={
 IMAGES:R2Binding;
 POLICIES:R2Binding;
 BACKUPS:R2Binding;
 MEDIA_CONTROL_SECRET?:string;
 MEDIA_R2_READINESS_ENABLED?:string;
 MEDIA_R2_PREVIEW_SCOPE?:string;
};

export default {async fetch(request:Request,env:Env){
 const reply=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='GET')return reply(405);
 if(env.MEDIA_R2_READINESS_ENABLED!=='true'||!env.MEDIA_CONTROL_SECRET)return reply(503);
 const path=new URL(request.url).pathname;
 if(path==='/internal/r2-readiness'){
  return r2Readiness(request,{images:env.IMAGES,policies:env.POLICIES,backups:env.BACKUPS},
   env.MEDIA_R2_PREVIEW_SCOPE,env.MEDIA_CONTROL_SECRET);
 }
 if(path.startsWith('/internal/r2-restore-proof/')){
  return r2RestoreProof(request,env.IMAGES,env.BACKUPS,env.MEDIA_R2_PREVIEW_SCOPE,env.MEDIA_CONTROL_SECRET);
 }
 return reply(404);
}};
