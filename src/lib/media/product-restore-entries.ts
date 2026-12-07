import type {RestoreEntryV1} from '@/lib/service-ledger/backup-policy-v1';
import {objectKey} from './model';
import type {ProductLibraryState} from './product-library';

/** Convert the ready image catalog to restore entries. The restore planner applies the deletion ledger. */
export function productImageRestoreEntries(site:string,library:ProductLibraryState):RestoreEntryV1[]{
 const seen=new Set<string>();
 const entries:RestoreEntryV1[]=[];
 for(const image of library.images){
  if(image.state!=='ready')continue;
  if(image.variants.length!==3||new Set(image.variants.map(variant=>variant.name)).size!==3){
   throw Error('PRODUCT_RESTORE_VARIANTS');
  }
  for(const variant of image.variants){
   if(variant.key!==objectKey(site,variant.id)||seen.has(variant.key)||!/^[a-f0-9]{64}$/.test(variant.hash)){
    throw Error('PRODUCT_RESTORE_REFERENCE');
   }
   seen.add(variant.key);
   entries.push({hpId:site,kind:'image',key:variant.key,sha256:variant.hash});
  }
 }
 return entries;
}

export function productImageGenerationKey(generation:string,key:string){
 if(!/^qa-[a-z0-9-]{1,64}$/.test(generation))throw Error('PRODUCT_IMAGE_BACKUP_SCOPE');
 return 'generations/'+generation+'/'+key;
}
