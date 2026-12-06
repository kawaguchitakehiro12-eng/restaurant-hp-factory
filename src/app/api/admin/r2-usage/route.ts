import {CustomerAccessError} from '@/lib/customer/server';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {readR2UsageV1} from '@/lib/media/r2-usage-v1';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(!ledgerPreviewEnabled()||process.env.VERCEL_GIT_COMMIT_REF!=='verify/service-operations-20261202'||
  process.env.SALES_R2_USAGE_ENABLED!=='true')return reply({error:'R2利用量の照合は準備中です。'},503);
 try{
  const {from,to,...extra}=await readOperatorJson(request,200);
  if(Object.keys(extra).length||typeof from!=='string'||typeof to!=='string')return reply({error:'集計期間を確認してください。'},400);
  await requireFreshLedgerOwner();
  const {SALES_R2_USAGE_ACCOUNT_ID:accountId,SALES_R2_USAGE_BUCKET:bucket,SALES_R2_USAGE_READ_TOKEN:token}=process.env;
  if(!accountId||!bucket||!token)return reply({error:'隔離バケットの設定を確認してください。'},503);
  return reply({data:await readR2UsageV1({accountId,bucket,token},from,to)});
 }catch(error){
  const status=error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:
   error instanceof Error&&error.message==='R2_USAGE_DATES'?400:503;
  return reply({error:'R2利用量を確認できません。'},status);
 }
}
