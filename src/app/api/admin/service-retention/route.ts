import {NextResponse} from 'next/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerOperator} from '@/lib/service-ledger/operator-server';
import {CustomerAccessError} from '@/lib/customer/server';
import {retentionFromSourceV1} from '@/lib/service-ledger/retention-source-v1';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(request:Request){
 if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);
 try{const {user,db,role}=await requireLedgerOperator();if(role!=='owner')return reply({error:'権限がありません。'},403);
  const q=new URL(request.url).searchParams,now=new Date(),month=q.get('month')??new Date(now.getTime()+9*3600000).toISOString().slice(0,7);
  if([...q.keys()].some(k=>k!=='month')||q.getAll('month').length>1||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))return reply({error:'対象月を確認してください。'},400);
  const start=month+'-01',[year,m]=month.split('-').map(Number),end=new Date(Date.UTC(year,m,1)).toISOString().slice(0,10);
  const {data,error}=await db.rpc('sales_retention_source_v1',{p_actor:user.id,p_from:start,p_until:end});
  if(error)return reply({error:'継続率を取得できません。'},error.code==='42501'?403:503);
  return reply({data:retentionFromSourceV1(data,start,end,now.toISOString())});
 }catch(e){return reply({error:'継続率を取得できません。'},e instanceof CustomerAccessError?e.status:503);}
}
