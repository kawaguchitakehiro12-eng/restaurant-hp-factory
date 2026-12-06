import {reclaimFixtureImageV1} from './reclamation-worker';
import {stageVerifiedFixtureRestoreV1} from '@/lib/service-ledger/isolated-restore-v1';

type Reclaim=Parameters<typeof reclaimFixtureImageV1>;
type Restore=Parameters<typeof stageVerifiedFixtureRestoreV1>;

/** Shared fault-injection fence for the isolated deletion and restore paths. */
export function createFixtureRecoveryFence(){
 let active=false;
 let requiresReview=false;

 function acquire(){
  if(active||requiresReview)throw Error('FIXTURE_RECOVERY_FENCED');
  active=true;
 }

 return {
  async reclaim(readCurrent:()=>Promise<Reclaim>){
   acquire();
   try{
    const result=await reclaimFixtureImageV1(...await readCurrent());
    if(result.outcome==='unknown')requiresReview=true;
    return result;
   }catch(error){
    requiresReview=true;
    throw error;
   }finally{active=false;}
  },
  async restore(readCurrent:()=>Promise<Restore>){
   acquire();
   try{
    const [entries,context,lab]=await readCurrent();
    return await stageVerifiedFixtureRestoreV1(entries,context,{
     kind:lab.kind,
     readFixture:entry=>lab.readFixture(entry),
     async stageAll(verified){
      try{await lab.stageAll(verified);}
      catch(error){requiresReview=true;throw error;}
     },
    });
   }finally{active=false;}
  },
 };
}
