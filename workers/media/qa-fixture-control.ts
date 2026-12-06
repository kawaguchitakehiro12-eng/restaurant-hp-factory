import {controlWorker} from '../../src/lib/media/control-worker';
import type {R2Binding} from '../../src/lib/media/r2';
import {R2Objects} from '../../src/lib/media/r2';
import {imageWorker} from '../../src/lib/media/worker';
import {validPolicy} from '../../src/lib/media/model';

type Env={
 IMAGES:R2Binding;
 POLICIES:R2Binding;
 MEDIA_QA_FIXTURE_CONTROL_ENABLED?:string;
 MEDIA_QA_FIXTURE_CONTROL_SECRET?:string;
 MEDIA_QA_FIXTURE_PUBLIC_ENABLED?:string;
};

const fixture='synthetic-r2-write-qa';
const asset='959f6d92f8078ea53608c42793d94ba8ede6e830a8c36ce3151b58a61537f0a0';

// A separate next-stage entry point. The deployed read-only Worker does not import it.
export default {async fetch(request:Request,env:Env){
 const reply=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
 const url=new URL(request.url);
 if(!url.search&&url.pathname===`/v1/${fixture}/${asset}.webp`&&env.MEDIA_QA_FIXTURE_PUBLIC_ENABLED==='true'){
  // A fresh policy per request makes re-suspension immediate and prevents cached public access.
  return imageWorker(new R2Objects(env.IMAGES),{async match(){return null;},async put(){}},async()=>{
   const row=await env.POLICIES.get('policies/'+fixture+'.json');
   if(!row?.size||row.size>1024)return null;
   const now=Date.now(),policy:unknown=JSON.parse(new TextDecoder().decode(await row.arrayBuffer()));
   return validPolicy(policy,fixture,now)&&policy.validUntil<=now+60_000&&
    policy.assets.length===1&&policy.assets[0]===asset?policy:null;
  })(request);
 }
 if(!['GET','PUT'].includes(request.method))return reply(405);
 if(url.search||!(/^\/internal\/sites\/synthetic-r2-write-qa\/[a-f0-9]{64}\.webp$/.test(url.pathname)||
  url.pathname==='/internal/policies/synthetic-r2-write-qa'))return reply(404);
 const secret=env.MEDIA_QA_FIXTURE_CONTROL_SECRET;
 if(env.MEDIA_QA_FIXTURE_CONTROL_ENABLED!=='true'||!secret||secret.length<32)return reply(503);
 return controlWorker(request,env.IMAGES,env.POLICIES,secret);
}};
