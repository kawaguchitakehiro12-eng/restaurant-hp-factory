type Env={
 SERVICE_HEALTH_ENABLED?:string;
 SERVICE_HEALTH_CHECK_REPRESENTATIVE_HP?:string;
 SERVICE_HEALTH_RUN_LEDGER?:string;
 SERVICE_HEALTH_RUN_DOCUMENT_ARCHIVE?:string;
 SALES_DOCUMENT_ARCHIVE_JOBS_KEY?:string;
 SERVICE_HEALTH_RUN_DOCUMENT_BACKUP?:string;
 SERVICE_HEALTH_DOCUMENT_BACKUP_ORIGIN?:string;
 SALES_DOCUMENT_BACKUP_JOBS_KEY?:string;
 SERVICE_LEDGER_SCHEDULER_KEY?:string;
 SALES_LEDGER_MONITOR_REPORT_KEY?:string;
 SERVICE_HEALTH_PREVIEW_ORIGIN?:string;
 SALES_LEDGER_MONITOR_KEY?:string;
 VERCEL_PREVIEW_MONITOR_TOKEN?:string;
};

function isAllowedPreviewOrigin(origin:string){
 return origin==='https://sakupage-stage5-e4apgddgt-kawaguchitakehiro12-8449s-projects.vercel.app'||
  /^https:\/\/restaurant-hp-factory-[a-z0-9]{7,12}\.vercel\.app$/.test(origin);
}

async function signature(key:string,time:string,scope="SAKUPAGE_LEDGER_HEALTH_V1",body=""){
 const bytes=Uint8Array.from(key.match(/../g)??[],piece=>Number.parseInt(piece,16));
 const imported=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const value=await crypto.subtle.sign('HMAC',imported,new TextEncoder().encode(scope+'\n'+time+'\n'+body));
 return Array.from(new Uint8Array(value),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export async function checkServiceHealth(env:Env,send:typeof fetch=fetch){
 if(env.SERVICE_HEALTH_ENABLED!=='true')return 'disabled';
 const origin=env.SERVICE_HEALTH_PREVIEW_ORIGIN??'',key=env.SALES_LEDGER_MONITOR_KEY??'';
 if(!isAllowedPreviewOrigin(origin)||
  !/^[a-f0-9]{64}$/.test(key)||!env.VERCEL_PREVIEW_MONITOR_TOKEN)return 'unconfigured';
 try{
  const time=String(Date.now());
  const response=await send(origin+'/api/internal/service-jobs/health',{
   headers:{'x-sakupage-time':time,'x-sakupage-signature':await signature(key,time),
    'x-vercel-protection-bypass':env.VERCEL_PREVIEW_MONITOR_TOKEN},
   redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store',
  });
  if(!response.headers.get('content-type')?.startsWith('application/json'))return 'unavailable';
  const data:unknown=await response.json();
  if(!data||typeof data!=='object'||!('state' in data)||!('testOnly' in data)||data.testOnly!==true)return 'unavailable';
  if(response.status===200&&data.state==='healthy')return 'healthy';
  if(response.status===503&&typeof data.state==='string'&&['disabled','missing','stale','unresolved'].includes(data.state))return data.state;
  return 'unavailable';
 }catch{return 'unavailable';}
}

export async function checkRepresentativeHp(env:Env,send:typeof fetch=fetch){
 if(env.SERVICE_HEALTH_CHECK_REPRESENTATIVE_HP!=='true')return 'disabled';
 const origin=env.SERVICE_HEALTH_PREVIEW_ORIGIN??'';
 if(!isAllowedPreviewOrigin(origin)||
  !env.VERCEL_PREVIEW_MONITOR_TOKEN)return 'unconfigured';
 try{
  const response=await send(origin+'/synthetic-stage3-recontract-qa-20261210',{
   headers:{'x-vercel-protection-bypass':env.VERCEL_PREVIEW_MONITOR_TOKEN},
   redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store',
  });
  await response.body?.cancel();
  return response.status===200&&response.headers.get('content-type')?.startsWith('text/html')?'healthy':'unavailable';
 }catch{return 'unavailable';}
}
export async function reportServiceHealth(env:Env,state:string,send:typeof fetch=fetch){
 const origin=env.SERVICE_HEALTH_PREVIEW_ORIGIN??'',key=env.SALES_LEDGER_MONITOR_REPORT_KEY??'';
 if(env.SERVICE_HEALTH_ENABLED!=='true'||!isAllowedPreviewOrigin(origin)||
  !/^[a-f0-9]{64}$/.test(key)||key===env.SALES_LEDGER_MONITOR_KEY||!env.VERCEL_PREVIEW_MONITOR_TOKEN||
  !['healthy','missing','stale','unresolved','unavailable'].includes(state))return false;
 try{
  const time=String(Date.now()),body=JSON.stringify({state});
  const response=await send(origin+'/api/internal/service-jobs/health/observe',{
   method:'POST',body,headers:{'content-type':'application/json','x-sakupage-time':time,
    'x-sakupage-signature':await signature(key,time,'SAKUPAGE_LEDGER_HEALTH_REPORT_V1',body),
    'x-vercel-protection-bypass':env.VERCEL_PREVIEW_MONITOR_TOKEN},
   redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store',
  });
  return response.status===204;
 }catch{return false;}
}

export async function runLedgerTick(env:Env,scheduledTime:number,send:typeof fetch=fetch){
 if(env.SERVICE_HEALTH_RUN_LEDGER!=='true')return 'disabled';
 const origin=env.SERVICE_HEALTH_PREVIEW_ORIGIN??'',key=env.SERVICE_LEDGER_SCHEDULER_KEY??'';
 if(!isAllowedPreviewOrigin(origin)||
  !/^[a-f0-9]{64}$/.test(key)||key===env.SALES_LEDGER_MONITOR_KEY||key===env.SALES_LEDGER_MONITOR_REPORT_KEY||
  !env.VERCEL_PREVIEW_MONITOR_TOKEN||!Number.isSafeInteger(scheduledTime)||scheduledTime<=0)return 'unconfigured';
 try{
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('sakupage-ledger-preview:'+origin+':'+scheduledTime)));
  const hex=Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
  const runId=hex.slice(0,8)+'-'+hex.slice(8,12)+'-4'+hex.slice(13,16)+'-8'+hex.slice(17,20)+'-'+hex.slice(20,32);
  const body=JSON.stringify({runId}),time=String(Date.now());
  const response=await send(origin+'/api/internal/service-jobs',{
   method:'POST',body,headers:{'content-type':'application/json','x-sakupage-time':time,
    'x-sakupage-signature':await signature(key,time,'SAKUPAGE_LEDGER_JOBS_V1',body),
    'x-vercel-protection-bypass':env.VERCEL_PREVIEW_MONITOR_TOKEN},
   redirect:'error',signal:AbortSignal.timeout(25000),cache:'no-store',
  });
  if(response.status!==200||!response.headers.get('content-type')?.startsWith('application/json'))return 'unconfirmed';
  const value=await response.json() as {testOnly?:boolean;data?:{runId?:string;outcome?:string;state?:string}}|null;
  if(value?.testOnly!==true||value.data?.runId!==runId)return 'unconfirmed';
  return value.data.outcome==='complete'||(value.data.outcome==='already_claimed'&&value.data.state==='completed')?'completed':'unconfirmed';
 }catch{return 'unconfirmed';}
}

export async function runDocumentArchiveTick(env:Env,send:typeof fetch=fetch){
 if(env.SERVICE_HEALTH_RUN_DOCUMENT_ARCHIVE!=='true')return 'disabled';
 const origin=env.SERVICE_HEALTH_PREVIEW_ORIGIN??'',key=env.SALES_DOCUMENT_ARCHIVE_JOBS_KEY??'';
 if(!isAllowedPreviewOrigin(origin)||
  !/^[a-f0-9]{64}$/.test(key)||!env.VERCEL_PREVIEW_MONITOR_TOKEN||
  [env.SERVICE_LEDGER_SCHEDULER_KEY,env.SALES_LEDGER_MONITOR_KEY,env.SALES_LEDGER_MONITOR_REPORT_KEY].includes(key))return 'unconfigured';
 try{
  const time=String(Date.now());
  const response=await send(origin+'/api/internal/document-originals/jobs',{
   method:'POST',headers:{'x-sakupage-time':time,
    'x-sakupage-signature':await signature(key,time,'SAKUPAGE_DOCUMENT_ARCHIVE_V1'),
    'x-vercel-protection-bypass':env.VERCEL_PREVIEW_MONITOR_TOKEN},
   redirect:'error',signal:AbortSignal.timeout(25000),cache:'no-store',
  });
  if(response.status!==200||!response.headers.get('content-type')?.startsWith('application/json'))return 'unconfirmed';
  const value=await response.json() as {testOnly?:boolean;data?:{saved?:number;retry?:number;review?:number;unknown?:number}}|null;
  const d=value?.data;
  if(value?.testOnly!==true||!d||d.unknown!==0)return 'unconfirmed';
  const counts=[d.saved,d.retry,d.review];
  if(!counts.every(n=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=3)||
   (d.saved??0)+(d.retry??0)+(d.review??0)>3)return 'unconfirmed';
  return d.review?'review':d.retry?'retry':d.saved?'saved':'idle';
 }catch{return 'unconfirmed';}
}

export async function runDocumentBackupTick(env:Env,send:typeof fetch=fetch){
 if(env.SERVICE_HEALTH_RUN_DOCUMENT_BACKUP!=='true')return 'disabled';
 const origin=env.SERVICE_HEALTH_DOCUMENT_BACKUP_ORIGIN??env.SERVICE_HEALTH_PREVIEW_ORIGIN??'';
 const key=env.SALES_DOCUMENT_BACKUP_JOBS_KEY??'';
 const allowedOrigin=env.SERVICE_HEALTH_DOCUMENT_BACKUP_ORIGIN
  ?origin==='https://sakupage-stage5-ds4dgrefo-kawaguchitakehiro12-8449s-projects.vercel.app'
  :isAllowedPreviewOrigin(origin);
 if(!allowedOrigin||
  !/^[a-f0-9]{64}$/.test(key)||!env.VERCEL_PREVIEW_MONITOR_TOKEN||
  [env.SALES_DOCUMENT_ARCHIVE_JOBS_KEY,env.SERVICE_LEDGER_SCHEDULER_KEY,env.SALES_LEDGER_MONITOR_KEY,env.SALES_LEDGER_MONITOR_REPORT_KEY].includes(key))return 'unconfigured';
 try{
  const body=JSON.stringify({scheduled:true}),time=String(Date.now());
  const response=await send(origin+'/api/internal/document-originals/backup',{
   method:'POST',body,headers:{'content-type':'application/json','x-sakupage-time':time,
    'x-sakupage-signature':await signature(key,time,'SAKUPAGE_DOCUMENT_BACKUP_V1',body),
    'x-vercel-protection-bypass':env.VERCEL_PREVIEW_MONITOR_TOKEN},
   redirect:'manual',signal:AbortSignal.timeout(25000),cache:'no-store',
  });
  if(response.status!==200||!response.headers.get('content-type')?.startsWith('application/json')){
   console.warn('service-document-preview-backup-http',response.status);
   await response.body?.cancel();
   return 'unconfirmed';
  }
  const d=await response.json() as {testOnly?:boolean;verifiedCount?:number;nextAfter?:string|null;generation?:string;manifestSha256?:string}|null;
  if(d?.testOnly!==true||typeof d.verifiedCount!=='number'||!Number.isInteger(d.verifiedCount))return 'unconfirmed';
  if(d.generation!==undefined){
   return /^qa-daily-v2-20\d{2}-\d{2}-\d{2}$/.test(d.generation)&&
    /^[0-9a-f]{64}$/.test(d.manifestSha256??'')&&d.nextAfter===null&&d.verifiedCount>=1&&d.verifiedCount<=100
    ?'scan-completed':'unconfirmed';
  }
  if(d.nextAfter===null&&d.verifiedCount>=0&&d.verifiedCount<16)return 'scan-completed';
  return d.verifiedCount===16&&typeof d.nextAfter==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(d.nextAfter)?'page-saved':'unconfirmed';
 }catch(error){
  console.warn('service-document-preview-backup-network',error instanceof Error?error.name:'unknown');
  return 'unconfirmed';
 }
}

export default {
 async scheduled(event:{scheduledTime:number;cron?:string},env:Env){
  if(event.cron==='7 16 * * *'){
   const backup=await runDocumentBackupTick(env);
   if(backup!=='disabled')console.info('service-document-preview-backup',backup);
   if(backup==='unconfirmed'||backup==='unconfigured')await reportServiceHealth(env,'unavailable');
   return;
  }
  const run=await runLedgerTick(env,event.scheduledTime);
  if(run!=='disabled')console.info('service-ledger-preview-run',run);
  const archive=await runDocumentArchiveTick(env);
  if(archive!=='disabled')console.info('service-document-preview-archive',archive);
  const [ledgerHealth,hp]=await Promise.all([checkServiceHealth(env),checkRepresentativeHp(env)]);
  if(hp!=='disabled')console.info('service-representative-hp-preview-health',hp);
  const documentJobsNeedAttention=archive==='unconfirmed'||archive==='unconfigured'||archive==='review';
  const ledgerRunNeedsAttention=run==='unconfirmed'||run==='unconfigured';
  const status=ledgerHealth==='unconfigured'||hp==='unavailable'||hp==='unconfigured'||
   (ledgerHealth==='healthy'&&(ledgerRunNeedsAttention||documentJobsNeedAttention))?'unavailable':ledgerHealth;
  if(status!=='disabled'){
   const recorded=await reportServiceHealth(env,status);
   console.info('service-ledger-preview-health',status,recorded?'recorded':'not-recorded');
  }
 },
 fetch(){return new Response(null,{status:404});},
};
