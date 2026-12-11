import {captureStage5Backup,stage5BackupEnabled} from '@/lib/service-ledger/stage5-backup-server';
import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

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
