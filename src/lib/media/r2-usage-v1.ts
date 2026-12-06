import 'server-only';

const operationLimit=100;
const query=`query R2Usage($accountTag:String!,$bucketName:String!,$startDate:Time!,$endDate:Time!){
 viewer{accounts(filter:{accountTag:$accountTag}){
  r2OperationsAdaptiveGroups(limit:${operationLimit},filter:{
   bucketName:$bucketName,datetime_geq:$startDate,datetime_lt:$endDate
  }){sum{requests} dimensions{bucketName actionType}}
 }}
}`;

function midnight(value:string){
 if(!/^20\d{2}-\d{2}-\d{2}$/.test(value))throw Error('R2_USAGE_DATES');
 const time=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)throw Error('R2_USAGE_DATES');
 return time;
}

/** Read-only Analytics query. Provider counters are usage evidence, not an invoice. */
export async function readR2UsageV1(config:{accountId:string;bucket:string;token:string},from:string,to:string,transport:typeof fetch=fetch){
 const start=midnight(from),end=midnight(to);
 if(end<=start||end-start>31*86_400_000||end>Date.now())throw Error('R2_USAGE_DATES');
 if(!/^[a-f0-9]{32}$/.test(config.accountId)||
  !/^sakupage-preview-[a-z0-9-]{1,45}$/.test(config.bucket)||!config.token)throw Error('R2_USAGE_INPUT');
 const response=await transport('https://api.cloudflare.com/client/v4/graphql',{
  method:'POST',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},redirect:'error',
  cache:'no-store',signal:AbortSignal.timeout(10000),
  body:JSON.stringify({query,variables:{accountTag:config.accountId,bucketName:config.bucket,
   startDate:new Date(start).toISOString(),endDate:new Date(end).toISOString()}}),
 });
 if(!response.ok||!response.body)throw Error('R2_USAGE_UNAVAILABLE');
 const reader=response.body.getReader(),parts:Uint8Array[]=[];
 let size=0;
 try{
  for(;;){
   const part=await reader.read();
   if(part.done)break;
   size+=part.value.length;
   if(size>64_000){await reader.cancel();throw Error('R2_USAGE_RESPONSE');}
   parts.push(part.value);
  }
 }finally{reader.releaseLock();}
 const body=JSON.parse(Buffer.concat(parts).toString('utf8'));
 const accounts=body?.data?.viewer?.accounts,rows=accounts?.[0]?.r2OperationsAdaptiveGroups;
 if(body?.errors!=null&&(!Array.isArray(body.errors)||body.errors.length>0)||
  !Array.isArray(accounts)||accounts.length!==1||
  !Array.isArray(rows)||rows.length>=operationLimit)throw Error('R2_USAGE_RESPONSE');
 const actions=new Set<string>();
 const operations=rows.map(row=>{
  const action=row?.dimensions?.actionType,requests=row?.sum?.requests;
  if(row?.dimensions?.bucketName!==config.bucket||typeof action!=='string'||!(/^[a-zA-Z0-9_-]{1,64}$/).test(action)||
   actions.has(action)||typeof requests!=='number'||!Number.isSafeInteger(requests)||requests<0)throw Error('R2_USAGE_RESPONSE');
  actions.add(action);
  return {action,requests};
 });
 return {source:'r2_analytics' as const,from,to,operations};
}
