import {CustomerAccessError} from '@/lib/customer/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {civilDate} from '@/lib/operations/model';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(request:Request){
 if(!ledgerPreviewEnabled())return reply({error:'入金集計は準備中です。'},503);
 try{
  const params=new URL(request.url).searchParams;
  const from=params.get('from'),to=params.get('to');
  if([...params.keys()].some(key=>key!=='from'&&key!=='to')||params.size!==(from===null&&to===null?0:2)||
   (from===null)!==(to===null))return reply({error:'集計期間を確認してください。'},400);
  if(from!==null&&to!==null){
   try{
    if(civilDate(from)>civilDate(to))return reply({error:'集計期間を確認してください。'},400);
   }catch{return reply({error:'集計期間を確認してください。'},400);}
  }
  const {user,db}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_cash_summary_v1',{p_actor:user.id,p_from:from,p_to:to});
  if(error)return reply({error:'入金集計を取得できません。'},error.code==='22023'?400:503);
  if(!data||!/^\d+$/.test(data.receivedYen)||!/^\d+$/.test(data.refundedYen)||! /^-?\d+$/.test(data.netReceivedYen)){
   return reply({error:'入金集計を取得できません。'},503);
  }
  return reply({data});
 }catch(error){return reply({error:'入金集計を取得できません。オーナー認証を確認してください。'},
  error instanceof CustomerAccessError?error.status:503);}
}
