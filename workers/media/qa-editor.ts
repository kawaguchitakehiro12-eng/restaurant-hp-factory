import {controlWorker} from '../../src/lib/media/control-worker';
import {verifyControl} from '../../src/lib/media/control-auth';
import type {R2Binding} from '../../src/lib/media/r2';

type Env={IMAGES:R2Binding;POLICIES:R2Binding;BACKUPS?:R2Binding;MEDIA_EDITOR_BACKUP_ENABLED?:string;MEDIA_EDITOR_CONTROL_SECRET?:string;MEDIA_EDITOR_PREVIEW_ENABLED?:string;STAGE5_BACKUP_MEDIA_READER_SECRET?:string};

/** Separate from the public image Worker. Only the approved synthetic sites are reachable. */
export default {async fetch(request:Request,env:Env){
 const stop=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
 if(!['GET','PUT'].includes(request.method))return stop(405);
 const url=new URL(request.url);
 if(url.search)return stop(404);
 const backupPath=/^\/internal\/product-backups\/[a-f0-9]{64}$/.test(url.pathname);
 if(!backupPath&&!/^\/internal\/sites\/(?:synthetic-hp-customer-qa-20261206|synthetic-stage3-recontract-qa-20261210)\/[a-z0-9-]{36}\.webp$/.test(url.pathname))return stop(404);
 const secret=env.MEDIA_EDITOR_CONTROL_SECRET;
 if(env.MEDIA_EDITOR_PREVIEW_ENABLED!=='true'||!secret||secret.length<32)return stop(503);
 if(backupPath&&(env.MEDIA_EDITOR_BACKUP_ENABLED!=='true'||!env.BACKUPS))return stop(404);
 const readerSecret=env.STAGE5_BACKUP_MEDIA_READER_SECRET;
 const readerRequest=url.pathname.startsWith('/internal/sites/synthetic-hp-customer-qa-20261206/')&&
  request.method==='GET'&&readerSecret&&readerSecret.length>=32&&readerSecret!==secret&&
  await verifyControl(request,new Uint8Array(),readerSecret);
 return controlWorker(request,env.IMAGES,env.POLICIES,readerRequest?readerSecret:secret,backupPath?env.BACKUPS:undefined,backupPath);
}};
