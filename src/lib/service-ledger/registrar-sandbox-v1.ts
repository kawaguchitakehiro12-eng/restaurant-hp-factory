import 'server-only';
export function registrarComV1(value:string){if(typeof value!=='string'||value!==value.trim()||value.startsWith('xn--')||!/^(?!-)[a-z0-9-]{1,63}(?<!-)\.com$/.test(value))throw Error('REGISTRAR_DOMAIN_UNSUPPORTED');return value;}
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('REGISTRAR_RESPONSE_INVALID');return v as Record<string,unknown>;};
function cents(value:unknown){if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,2})?$/.test(value))throw Error('REGISTRAR_PRICE_INVALID');const [whole,fraction='']=value.split('.');return Number(whole)*100+Number(fraction.padEnd(2,'0'));}
export type SandboxDomainQuoteV1={mode:'sandbox';domain:string;eligible:boolean;registrationCents:number|null;renewalCents:number|null;currency:'USD'|null;checkedAt:string};
/** Official registrar-sandbox namespace only. No purchase/update/DNS method or environment-key reader. */
export class RegistrarSandboxV1{
 private prefix:string;
 constructor(accountId:string,private token:string,private transport:typeof fetch,private now=()=>Date.now()){
  if(!/^[a-f0-9]{32}$/i.test(accountId)||!token||token.length>500||/[\r\n]/.test(token))throw Error('REGISTRAR_CONFIGURATION');
  this.prefix='https://api.cloudflare.com/client/v4/accounts/'+accountId+'/registrar-sandbox/';
 }
 private async request(path:string,body?:unknown){
  try{const r=await this.transport(this.prefix+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+this.token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error();const text=await r.text();if(text.length>250000)throw Error();const value=object(JSON.parse(text));if(value.success!==true)throw Error();return object(value.result);}catch{throw Error('REGISTRAR_SANDBOX_RESULT_UNAVAILABLE');}
 }
 async check(domain:string):Promise<SandboxDomainQuoteV1>{
  registrarComV1(domain);const result=await this.request('domain-check',{domains:[domain]});
  if(!Array.isArray(result.domains)||result.domains.length!==1)throw Error('REGISTRAR_RESPONSE_INVALID');const item=object(result.domains[0]);if(item.name!==domain||typeof item.registrable!=='boolean')throw Error('REGISTRAR_RESPONSE_INVALID');
  const checkedAt=new Date(this.now()).toISOString();
  if(item.registrable!==true||item.tier!=='standard')return{mode:'sandbox',domain,eligible:false,registrationCents:null,renewalCents:null,currency:null,checkedAt};
  const price=object(item.pricing);if(price.currency!=='USD')throw Error('REGISTRAR_CURRENCY_UNSUPPORTED');
  return{mode:'sandbox',domain,eligible:true,registrationCents:cents(price.registration_cost),renewalCents:cents(price.renewal_cost),currency:'USD',checkedAt};
 }
 async registrationStatus(domain:string){
  registrarComV1(domain);const r=await this.request('registrations/'+domain+'/registration-status');
  if(r.domain_name!==domain||!['in_progress','succeeded','failed','action_required','blocked'].includes(String(r.state))||typeof r.completed!=='boolean'||r.state==='in_progress'&&r.completed||r.state==='succeeded'&&!r.completed)throw Error('REGISTRAR_RESPONSE_INVALID');
  // Registrar completion alone does not prove DNS/SSL/Vercel readiness or HP publication.
  if(r.state==='succeeded'){const registration=object(object(r.context).registration);if(registration.domain_name!==domain||registration.status!=='active'||typeof registration.expires_at!=='string'||!Number.isFinite(Date.parse(registration.expires_at))||typeof registration.auto_renew!=='boolean')throw Error('REGISTRAR_RESPONSE_INVALID');return{mode:'sandbox' as const,domain,state:'succeeded' as const,expiresAt:registration.expires_at,autoRenew:registration.auto_renew,publicationReady:false as const};}
  return{mode:'sandbox' as const,domain,state:String(r.state),publicationReady:false as const};
 }
}
/** Explicit FX and extra costs; estimate is never a provider charge or purchase permission. */
export function estimateDomainBudgetV1(quote:SandboxDomainQuoteV1,jpyPerUsd:string,extraYen:number){
 if(!quote.eligible||quote.currency!=='USD'||quote.registrationCents===null||quote.renewalCents===null||![quote.registrationCents,quote.renewalCents,extraYen].every(n=>Number.isSafeInteger(n)&&n>=0)||!/^[1-9][0-9]{0,4}(\.[0-9]{1,4})?$/.test(jpyPerUsd))throw Error('DOMAIN_BUDGET_INPUT');
 const [whole,fraction='']=jpyPerUsd.split('.'),rate=BigInt(whole)*BigInt(10000)+BigInt(fraction.padEnd(4,'0'));
 const yen=(c:number)=>{const result=(BigInt(c)*rate+BigInt(999999))/BigInt(1000000)+BigInt(extraYen);if(result>BigInt(Number.MAX_SAFE_INTEGER))throw Error('DOMAIN_BUDGET_OVERFLOW');return Number(result);};
 const registrationYen=yen(quote.registrationCents),renewalYen=yen(quote.renewalCents);
 return{estimated:true as const,registrationYen,renewalYen,withinAnnualBudget:registrationYen<=2500&&renewalYen<=2500,purchaseAuthorized:false as const};
}
