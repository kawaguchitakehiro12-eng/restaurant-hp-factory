import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {civilDate} from '@/lib/operations/model';
import {operatorDirectoryPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const money=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=100000000;
export async function POST(request:Request){
 if(!operatorDirectoryPreviewEnabled())return reply({error:'原価登録は準備中です。'},503);
 try{
  const {id,site,month,category,basis,amount,cash,paidOn,description,...extra}=await readOperatorJson(request,3000);
  if(Object.keys(extra).length||!supportUuid(id)||!(site===null||typeof site==='string'&&/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(site))||
   typeof month!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||
   !['domain','hosting','database','storage','payments','email','api','direct'].includes(String(category))||
   !['actual','estimate'].includes(String(basis))||!money(amount)||!money(cash)||typeof description!=='string'||
   !description.trim()||description.length>1000||(cash===0?paidOn!==null:typeof paidOn!=='string'||basis!=='actual')){
   return reply({error:'原価・実支出の入力を確認してください。'},400);
  }
  if(typeof paidOn==='string'){try{civilDate(paidOn);}catch{return reply({error:'支出日を確認してください。'},400);}}
  const {user,db}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_record_cost_fact_v1',{p_actor:user.id,p_id:id,p_site:site,p_month:month+'-01',p_category:category,
   p_basis:basis,p_amount:amount,p_cash:cash,p_paid:paidOn,p_description:description.trim()});
  if(error||data?.requestId!==id||data?.saved!==true)return reply({error:'原価記録を確認してください。'},error?.code==='PT409'?409:
   error?.code==='42501'?403:['22023','23514','23503'].includes(error?.code??'')?400:503);
  return reply({data});
 }catch(error){return reply({error:'原価記録を確認してください。'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);}
}
