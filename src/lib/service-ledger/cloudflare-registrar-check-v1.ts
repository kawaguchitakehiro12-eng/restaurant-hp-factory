import 'server-only';
import {previewComDomain} from '@/lib/stores/domain-connection-preview';

type Quote={domain:string;status:'available'|'unavailable'|'review';currency:string|null;registration:string|null;renewal:string|null};
const decimal=(value:unknown):value is string=>typeof value==='string'&&/^\d{1,9}(\.\d{1,4})?$/.test(value);

/** Fixed registry check endpoint. Returned amounts retain the provider currency. */
export async function checkApprovedRegistrarCandidatesV1(accountId:string,token:string,domains:readonly string[],transport:typeof fetch=fetch){
 if(!/^[a-f0-9]{32}$/.test(accountId)||!token||domains.length<1||domains.length>5||
  !domains.every(previewComDomain)||new Set(domains).size!==domains.length)throw Error('REGISTRAR_CHECK_INPUT');
 const response=await transport('https://api.cloudflare.com/client/v4/accounts/'+accountId+'/registrar/domain-check',{
  method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({domains}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
 });
 if(!response.ok)throw Error('REGISTRAR_CHECK_UNAVAILABLE');
 const reader=response.body?.getReader();
 if(!reader)throw Error('REGISTRAR_CHECK_UNAVAILABLE');
 let size=0;const chunks:Uint8Array[]=[];
 try{
  for(;;){
   const part=await reader.read();
   if(part.done)break;
   size+=part.value.length;
   if(size>100_000){await reader.cancel();throw Error('REGISTRAR_CHECK_RESPONSE');}
   chunks.push(part.value);
  }
 }finally{reader.releaseLock();}
 const body=JSON.parse(Buffer.concat(chunks).toString()) as {success?:boolean;result?:{domains?:unknown}};
 const results=body.result?.domains;
 if(body.success!==true||!Array.isArray(results)||results.length!==domains.length)throw Error('REGISTRAR_CHECK_RESPONSE');
 const quotes=new Map<string,Quote>();
 for(const item of results){
  if(!item||typeof item.name!=='string'||!domains.includes(item.name)||quotes.has(item.name)||typeof item.registrable!=='boolean')throw Error('REGISTRAR_CHECK_RESPONSE');
  const rate=item.pricing;
  const quoted=item.registrable&&item.tier==='standard'&&typeof rate?.currency==='string'&&/^[A-Z]{3}$/.test(rate.currency)&&
    decimal(rate.registration_cost)&&decimal(rate.renewal_cost);
  quotes.set(item.name,{domain:item.name,status:quoted?'available':!item.registrable&&item.reason==='domain_unavailable'?'unavailable':'review',
   currency:quoted?rate.currency:null,registration:quoted?rate.registration_cost:null,renewal:quoted?rate.renewal_cost:null});
 }
 return domains.map(domain=>quotes.get(domain)!);
}
