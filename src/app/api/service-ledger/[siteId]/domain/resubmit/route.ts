import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {ApplicationInputError,parseDomainResubmission} from '@/lib/service-ledger/application-profile';
import {domainResubmissionEnabled} from '@/lib/service-ledger/config';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request,{params}:{params:Promise<{siteId:string}>}){
 const {siteId}=await params;
 if(!domainResubmissionEnabled(siteId))return reply({error:'再提出は準備中です。'},503);
 try{
  const {requestId,revision,candidates,...extra}=await readOperatorJson(request,3000);
  if(Object.keys(extra).length||!supportUuid(requestId)||typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<1){
   return reply({error:'希望ドメインを確認してください。'},400);
  }
  const domains=parseDomainResubmission(candidates),{user,db,role}=await requireLedgerHpAccess(siteId);
  if(role!=='customer')return reply({error:'顧客本人の操作が必要です。'},403);
  const {data,error}=await db.rpc('sales_domain_candidates_v1',{p_actor:user.id,p_site:siteId,p_action:'resubmit',
   p_request:requestId,p_revision:revision,p_candidates:domains});
  if(error?.code==='PT409')return reply({error:'現在の受付状態を確認し、再読み込みしてください。'},409);
  if(error?.code==='42501')return reply({error:'対象店舗を確認してください。'},403);
  if(error||data?.saved!==true||data.requestId!==requestId||data.revision!==revision+1)throw Error('DOMAIN_RESUBMISSION_UNKNOWN');
  return reply(data);
 }catch(error){
  if(error instanceof ApplicationInputError)return reply({error:error.message},400);
  return reply({error:'再提出の結果を確認できません。'},error instanceof CustomerAccessError||error instanceof OperatorInputError?error.status:503);
 }
}
