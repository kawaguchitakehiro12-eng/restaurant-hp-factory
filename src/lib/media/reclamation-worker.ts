import {planImageReclamationV1} from './reclamation-plan';

type Candidate=Parameters<typeof planImageReclamationV1>[0];
type Inventory=Parameters<typeof planImageReclamationV1>[1];
type Backup=Parameters<typeof planImageReclamationV1>[2];
type Snapshot={generation:string;sha256:string;bytes:number};
type IsolatedCapabilities={
 kind:'isolated-fixture';
 /** Durable fence must be bound to this revision and stay held for an uncertain outcome. */
 claim(key:string,revision:string):Promise<{claimed:boolean;replayed:boolean}>;
 head(key:string):Promise<Snapshot|null>;
 deleteIfGeneration(key:string,generation:string):Promise<'deleted'|'changed'|'unknown'>;
 record(key:string,outcome:'removed'|'hold'|'unknown'):Promise<void>;
};

/** Local fault-injection worker. No hosted storage adapter implements this capability. */
export async function reclaimFixtureImageV1(candidate:Candidate,inventory:Inventory,backup:Backup,now:string,capability:IsolatedCapabilities){
 if(capability.kind!=='isolated-fixture'||!/^synthetic-[a-zA-Z0-9_-]+$/.test(candidate.siteId))throw Error('IMAGE_RECLAMATION_FIXTURE_REQUIRED');
 const plan=planImageReclamationV1(candidate,inventory,backup,now);
 if(plan.state!=='ready_for_review')return{outcome:'hold' as const};
 try{
  const claim=await capability.claim(plan.key,plan.expectedInventoryRevision);
  if(!claim.claimed||claim.replayed)return{outcome:'unknown' as const};
  const snapshot=await capability.head(plan.key);
  let outcome:'removed'|'hold'|'unknown'='unknown';
  if(!snapshot){
   outcome='removed';
  }else if(!snapshot.generation||snapshot.sha256!==plan.expectedSha256||snapshot.bytes!==plan.expectedBytes){
   outcome='hold';
  }else{
   const result=await capability.deleteIfGeneration(plan.key,snapshot.generation).catch(()=> 'unknown' as const);
   const retained=await capability.head(plan.key);
   if(!retained)outcome='removed';
   else if(result==='changed')outcome='hold';
  }
  await capability.record(plan.key,outcome);
  return{outcome};
 }catch{return{outcome:'unknown' as const};}
}
