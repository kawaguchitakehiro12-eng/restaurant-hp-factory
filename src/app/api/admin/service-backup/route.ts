import {captureStage5Backup,stage5BackupEnabled} from '@/lib/service-ledger/stage5-backup-server';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET(request:Request){
 if(!stage5BackupEnabled())return reply({state:'disabled'},503);
 const generation=new URL(request.url).searchParams.get('generation');
 if(!generation||!/^qa-[a-z0-9-]{1,64}$/.test(generation))return reply({state:'invalid'},400);
 try{
  const {db,user}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_stage5_backup_status_v1',{p_actor:user.id});
  if(error||!Array.isArray(data?.recent))return reply({state:'unconfirmed'},503);
  const receipt=data.recent.find((item:unknown)=>item&&typeof item==='object'&&'id' in item&&item.id===generation);
  if(!receipt||typeof receipt.sha256!=='string'||!/^[a-f0-9]{64}$/.test(receipt.sha256)){
   return reply({state:'unconfirmed'},404);
  }
  return reply({state:'verified',generation,manifestSha256:receipt.sha256});
 }catch(error){
  return reply({state:'unconfirmed'},error instanceof CustomerAccessError?error.status:503);
 }
}

export async function POST(request:Request){
 if(!stage5BackupEnabled())return reply({state:'disabled'},503);
 try{
  const {generation,...extra}=await readOperatorJson(request,160);
  if(Object.keys(extra).length||typeof generation!=='string'||!/^qa-[a-z0-9-]{1,64}$/.test(generation))return reply({state:'invalid'},400);
  const {db,user}=await requireFreshLedgerOwner();
  const result=await captureStage5Backup(db,user.id,generation);
  return reply({state:'verified',testOnly:true,...result});
 }catch(error){
  return reply({state:'unconfirmed'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);
 }
}
