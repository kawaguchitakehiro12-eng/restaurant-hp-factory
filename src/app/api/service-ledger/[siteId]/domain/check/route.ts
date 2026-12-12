import {checkOperatorMutation,OperatorInputError} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {checkApprovedRegistrarCandidatesV1} from '@/lib/service-ledger/cloudflare-registrar-check-v1';
import {domainConnectionPreviewEnabled,previewComDomain} from '@/lib/stores/domain-connection-preview';
import {domainResubmissionEnabled} from '@/lib/service-ledger/config';
import {randomUUID} from 'node:crypto';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 const {siteId}=await params;
 const resubmission=domainResubmissionEnabled(siteId);
 const resubmissionPreview=resubmission&&process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206';
 if((!domainConnectionPreviewEnabled()&&!resubmissionPreview)||process.env.SALES_REGISTRAR_CHECK_ENABLED!=='true'||
  !/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(siteId))return reply({state:'disabled'},503);
 try{
  checkOperatorMutation(request);
  const reader=request.body?.getReader();
  if(reader){
   try{
    for(;;){
     const {done,value}=await reader.read();
     if(done)break;
     if(value.byteLength>0){
      await reader.cancel();
      return reply({state:'invalid'},400);
     }
    }
   }finally{reader.releaseLock();}
  }
  const {user,db,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_domain_read_v1',{p_actor:user.id,p_site:siteId});
  if(error||data?.role!=='owner'||!data.item||!['requested','approved'].includes(data.item.state))return reply({state:'unconfirmed'},409);
  const {data:contract,error:contractError}=await db.from('sales_contracts').select('contractor,state,ended_on')
   .eq('id',data.item.contractId).eq('site_id',siteId).maybeSingle();
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date());
  if(contractError||!contract||!['active','cancellation_requested'].includes(contract.state)||
   contract.ended_on&&contract.ended_on<today)return reply({state:'unconfirmed'},409);
  const current=resubmission?await db.rpc('sales_domain_candidates_v1',{p_actor:user.id,p_site:siteId}):null;
  if(current&&(current.error||!Array.isArray(current.data?.candidates)||current.data.revision!==data.item.revision))return reply({state:'unconfirmed'},409);
  const domains=current?.data.candidates??Array.from({length:5},(_,index)=>contract.contractor?.['domain'+(index+1)]).filter(Boolean);
  if(!domains.length||!domains.every(previewComDomain))return reply({state:'unconfirmed'},409);
  const quotes=await checkApprovedRegistrarCandidatesV1(process.env.SALES_REGISTRAR_ACCOUNT_ID??'',process.env.SALES_REGISTRAR_CHECK_TOKEN??'',domains);
  if(resubmission&&data.item.state==='requested'&&!current?.data.canResubmit&&quotes.length>=3&&quotes.every(quote=>quote.status==='unavailable')){
   const receipt=await db.rpc('sales_domain_candidates_v1',{p_actor:user.id,p_site:siteId,p_action:'unavailable',
    p_revision:data.item.revision,p_candidates:domains,p_request:randomUUID(),p_reauth:reauthenticatedAt,p_session:sessionId});
   if(receipt.error||receipt.data?.saved!==true)return reply({state:'unconfirmed'},409);
  }
  return reply({quotes,purchaseAuthorized:false,testOnly:true});
 }catch(error){return reply({state:'unconfirmed'},error instanceof CustomerAccessError||error instanceof OperatorInputError?error.status:503);}
}
