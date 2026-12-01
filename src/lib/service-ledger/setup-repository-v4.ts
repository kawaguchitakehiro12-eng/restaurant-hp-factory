import 'server-only';
import type {SetupContextV4,SetupRepositoryV4,SetupSessionV4} from './setup-coordinator-v4';
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string}|null}>};
/** Context is derived from authenticated application-resume data, not spread from request JSON. */
export function createSetupRepositoryV4(db:Db,context:SetupContextV4):SetupRepositoryV4{
 return{async command(action,data,revision,requestId){
  const result=await db.rpc('sales_setup_command_v4',{p_actor:context.actorId,p_application:context.applicationId,p_setup:context.sessionId,p_action:action,p_data:data,p_revision:revision,p_request:requestId});
  if(result.error)throw Error(result.error.code==='42501'?'SETUP_ACCESS_DENIED':result.error.code==='PT409'?'SETUP_CONFLICT_RELOAD':'SETUP_RECEIPT_UNKNOWN');
  if(action==='read')return{session:result.data as SetupSessionV4,replayed:false};
  const receipt=result.data as {saved?:boolean;replayed?:boolean;session?:SetupSessionV4}|null;
  if(receipt?.saved!==true||typeof receipt.replayed!=='boolean'||!receipt.session)throw Error('SETUP_RECEIPT_UNKNOWN');
  return{session:receipt.session,replayed:receipt.replayed};
 }};
}
