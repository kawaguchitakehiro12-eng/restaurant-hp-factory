import {objectKey} from './model';

type Candidate={siteId:string;variantId:string;key:string;sha256:string;bytes:number;deletedAt:string};
type Inventory={
 complete:boolean;
 revision:string;
 references:readonly {key:string;hpId:string;state:'live'|'reserved'|'retained'|'unknown'}[];
};
type BackupProof={key:string;sha256:string;bytes:number;verifiedAt:string;restorable:boolean};
const sha=/^[a-f0-9]{64}$/;

/** Offline planning for a future generation-conditional worker. No object access or deletion. */
export function planImageReclamationV1(candidate:Candidate,inventory:Inventory,backup:BackupProof|null,observedAt:string){
 if(candidate.key!==objectKey(candidate.siteId,candidate.variantId)||!sha.test(candidate.sha256)
  ||!Number.isSafeInteger(candidate.bytes)||candidate.bytes<1)throw Error('IMAGE_RECLAMATION_IDENTITY');
 const now=Date.parse(observedAt),deleted=Date.parse(candidate.deletedAt);
 if(!Number.isFinite(now)||!Number.isFinite(deleted)||deleted>now)throw Error('IMAGE_RECLAMATION_TIME');
 const hold=(reason:string)=>({state:'hold' as const,reason,physicalDeletionAuthorized:false as const});
 if(inventory.complete!==true||!inventory.revision.trim())return hold('inventory_unverified');
 if(inventory.references.some(ref=>ref.key===candidate.key))return hold('reference_remaining');
 if(!backup||backup.restorable!==true||backup.key!==candidate.key||backup.sha256!==candidate.sha256
  ||backup.bytes!==candidate.bytes||!Number.isFinite(Date.parse(backup.verifiedAt))||Date.parse(backup.verifiedAt)>now){
  return hold('backup_unverified');
 }
 return {
  state:'ready_for_review' as const,
  key:candidate.key,
  expectedSha256:candidate.sha256,
  expectedBytes:candidate.bytes,
  expectedInventoryRevision:inventory.revision,
  requiresWriteFence:true as const,
  physicalDeletionAuthorized:false as const,
 };
}
