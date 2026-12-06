import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {civilDate} from '@/lib/operations/model';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {operatorDirectoryPreviewEnabled} from '@/lib/service-ledger/config';
import {previewComDomain} from '@/lib/stores/domain-connection-preview';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(!operatorDirectoryPreviewEnabled()||process.env.SALES_COST_SOURCES_ENABLED!=='true')return reply({error:'年額原価の登録は準備中です。'},503);
 try{
  const {site,domain,reference,coverageOn,paidOn,yen,...extra}=await readOperatorJson(request,1500);
  if(Object.keys(extra).length||typeof site!=='string'||!/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(site)||!previewComDomain(domain)||
   typeof reference!=='string'||!/^[a-zA-Z0-9_.:-]{4,100}$/.test(reference)||typeof yen!=='number'||!Number.isSafeInteger(yen)||yen<0||yen>2500){
   return reply({error:'取得・更新の記録を確認してください。'},400);
  }
  let coverage:string,paid:string;
  try{coverage=civilDate(coverageOn);paid=civilDate(paidOn);}catch{return reply({error:'利用開始日と実支出日を確認してください。'},400);}
  const {user,db,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_record_domain_annual_cost_v1',{p_actor:user.id,p_site:site,p_domain:domain,p_reference:reference,
   p_coverage:coverage,p_paid:paid,p_total:yen,p_reauth:reauthenticatedAt,p_session:sessionId});
  if(error||data!==true)return reply({error:'接続確認、支出、対象期間を確認してください。'},
   error?.code==='42501'?403:error?.code==='PT409'?409:['22023','23505'].includes(error?.code??'')?400:503);
  return reply({saved:true});
 }catch(error){return reply({error:'年額原価を登録できません。'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);}
}
