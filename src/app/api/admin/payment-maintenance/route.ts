import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {databaseMaintenanceEnabled} from '@/lib/service-ledger/maintenance-server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';

const reply=(state:string,status=200)=>Response.json({state},{status,headers:{'Cache-Control':'private, no-store'}});

function jstTime(value:unknown){
 if(value===null)return null;
 if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw new OperatorInputError('日時を確認してください。');
 const date=new Date(value+'+09:00');
 if(!Number.isFinite(date.valueOf())||new Date(date.valueOf()+32_400_000).toISOString().slice(0,16)!==value){
  throw new OperatorInputError('日時を確認してください。');
 }
 return date.toISOString();
}

export async function POST(request:Request){
 if(!databaseMaintenanceEnabled())return reply('disabled',503);
 try{
  const {revision,start,end,reason,emergency,...extra}=await readOperatorJson(request,4000);
  if(Object.keys(extra).length||typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<0||
   typeof reason!=='string'||!reason.trim()||reason.trim().length>500||typeof emergency!=='boolean')return reply('invalid',400);
  const starts=jstTime(start),ends=jstTime(end);
  const {db,user,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_payment_maintenance_set_v1',{
   p_actor:user.id,p_revision:revision,p_start:starts,p_end:ends,p_reason:reason.trim(),
   p_emergency:emergency,p_at:reauthenticatedAt,p_session:sessionId,
  });
  if(error||data?.revision!==revision+1){
   if(error?.code==='PT409')return reply('conflict',409);
   if(error?.code==='PT422')return reply('notice',422);
   if(error?.code==='42501')return reply('reauth',403);
   if(error?.code==='22023')return reply('invalid',400);
   return reply('unknown',503);
  }
  return reply('saved');
 }catch(error){
  if(error instanceof OperatorInputError)return reply('invalid',error.status);
  if(error instanceof CustomerAccessError&&[401,403].includes(error.status))return reply('reauth',error.status);
  return reply('unknown',503);
 }
}
