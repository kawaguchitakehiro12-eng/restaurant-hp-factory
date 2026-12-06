import 'server-only';
import {reclaimFixtureImageV1} from './reclamation-worker';
import {stageVerifiedFixtureRestoreV1} from '@/lib/service-ledger/isolated-restore-v1';
import {supportUuid} from '@/lib/service-ledger/support-v1';

type Rpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
type Proof={actorId:string;sessionId:string;reauthenticatedAt:string};

/** The SQL fence must commit before readers obtain inventory or tombstones. */
export function createDurableFixtureRecovery(rpc:Rpc,proof:Proof){
 async function transition(run:string,kind:'reclaim'|'restore',action:'claim'|'complete'|'unknown'){
  const {data,error}=await rpc('sales_image_recovery_fence_v1',{
   p_actor:proof.actorId,p_session:proof.sessionId,p_reauth:proof.reauthenticatedAt,
   p_run:run,p_kind:kind,p_action:action,
  });
  const receipt=data as {state?:unknown;acquired?:unknown}|null;
  if(error||!receipt||typeof receipt.acquired!=='boolean')throw Error('RECOVERY_FENCE_RECEIPT_UNKNOWN');
  return receipt;
 }
 async function fenced<T>(run:string,kind:'reclaim'|'restore',work:()=>Promise<T>,uncertain:(result:T)=>boolean){
  if(!supportUuid(run))throw Error('RECOVERY_RUN_ID');
  const claim=await transition(run,kind,'claim');
  if(!claim.acquired||claim.state!=='running')throw Error('RECOVERY_RUN_BLOCKED');
  let result:T;
  try{result=await work();}
  catch(error){
   await transition(run,kind,'unknown').catch(()=>{});
   throw error;
  }
  const final=uncertain(result)?'unknown':'complete';
  const receipt=await transition(run,kind,final);
  if(receipt.state!==final||receipt.acquired!==false)throw Error('RECOVERY_FENCE_RECEIPT_UNKNOWN');
  return result;
 }
 return {
  reclaim:(run:string,readCurrent:()=>Promise<Parameters<typeof reclaimFixtureImageV1>>)=>
   fenced(run,'reclaim',async()=>reclaimFixtureImageV1(...await readCurrent()),result=>result.outcome==='unknown'),
  restore:(run:string,readCurrent:()=>Promise<Parameters<typeof stageVerifiedFixtureRestoreV1>>)=>
   fenced(run,'restore',async()=>stageVerifiedFixtureRestoreV1(...await readCurrent()),()=>false),
 };
}
