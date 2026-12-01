import {compactCustomerBody,expandCustomerReceipt} from '@/lib/data/site-save-transport';
import {browserApiFetch,readApiJson,apiErrorMessage,SaveResultUnknownError} from '@/lib/browser/api-fetch';
import {parseCustomerSaveResponse} from './save-response';
import {serializeSaveBody} from '@/lib/data/json-body';
import type {CustomerSite,CustomerContent} from '@/types/customer-site';
export class CustomerSaveRejected extends Error {constructor(public readonly status:number,message:string){super(message);}}
const canonical=(v:unknown)=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
export async function confirmCustomerSave(site:CustomerSite,content:CustomerContent):Promise<CustomerSite>{
 const response=await browserApiFetch('/api/customer/sites/'+encodeURIComponent(site.slug),{cache:'no-store'});
 if(!response.ok)throw new SaveResultUnknownError();
 let fresh:CustomerSite;try{fresh=parseCustomerSaveResponse(await readApiJson(response),site);}catch{throw new SaveResultUnknownError();}
 if(fresh.revision===site.revision||canonical(fresh.content)!==canonical(content))throw new SaveResultUnknownError();
 return fresh;
}
export async function saveCustomerContent(site:CustomerSite,content:CustomerContent):Promise<CustomerSite>{
 try{
  const response=await browserApiFetch('/api/customer/sites/'+encodeURIComponent(site.slug),{method:'PATCH',headers:{'Content-Type':'application/json'},body:serializeSaveBody(compactCustomerBody(content,site))});
  if(response.status>=400&&response.status<500){const body=await response.json().catch(()=>({}));throw new CustomerSaveRejected(response.status,apiErrorMessage(body,response.status));}
  if(!response.ok&&response.headers.get("X-SAKUPAGE-Save-Result")==="not-started")throw new CustomerSaveRejected(response.status,apiErrorMessage(await response.json().catch(()=>({})),response.status));
  if(!response.ok)throw new SaveResultUnknownError();
  try{const saved=parseCustomerSaveResponse(expandCustomerReceipt(await readApiJson(response),content),site);if(saved.revision===site.revision)throw new SaveResultUnknownError();return saved;}catch{throw new SaveResultUnknownError();}
 }catch(error){
  if(error instanceof CustomerSaveRejected)throw error;
  try{return await confirmCustomerSave(site,content);}catch{throw new SaveResultUnknownError();}
 }
}
