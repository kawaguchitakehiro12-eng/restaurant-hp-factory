import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {domainConnectionPreviewEnabled,previewComDomain} from '@/lib/stores/domain-connection-preview';
import {civilDate} from '@/lib/operations/model';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const instant=(value:unknown)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&value.length<=40&&Number.isFinite(Date.parse(value));
export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 const {siteId}=await params;
 if(!domainConnectionPreviewEnabled()||!/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(siteId))return reply({state:'disabled'},503);
 try{
  const {revision,domain,registeredAt,dnsVerifiedAt,tlsVerifiedAt,expiresOn,...extra}=await readOperatorJson(request,1000);
  if(Object.keys(extra).length||!Number.isSafeInteger(revision)||Number(revision)<1||!previewComDomain(domain)||
   ![registeredAt,dnsVerifiedAt,tlsVerifiedAt].every(instant)||typeof expiresOn!=='string')return reply({state:'invalid'},400);
  try{civilDate(expiresOn);}catch{return reply({state:'invalid'},400);}
  const {user,db,sessionId,reauthenticatedAt}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_record_domain_connection_v1',{p_actor:user.id,p_site:siteId,p_revision:revision,p_domain:domain,
   p_registered:registeredAt,p_dns:dnsVerifiedAt,p_tls:tlsVerifiedAt,p_expires:expiresOn,p_reauth:reauthenticatedAt,p_session:sessionId});
  if(error)return reply({state:'unconfirmed'},error.code==='42501'?403:error.code==='22023'?400:error.code==='PT409'?409:503);
  if(data?.saved!==true||typeof data.replayed!=='boolean')return reply({state:'unconfirmed'},503);
  return reply({saved:true,replayed:data.replayed,testOnly:true});
 }catch(error){
  return reply({state:'unconfirmed'},error instanceof CustomerAccessError||error instanceof OperatorInputError?error.status:503);
 }
}
