import 'server-only';
import {createHash} from 'node:crypto';
import type {RestoreEntryV1} from '@/lib/service-ledger/backup-policy-v1';
import {productImageRestoreEntries,productImageGenerationKey} from './product-restore-entries';
import type {ProductLibraryState} from './product-library';

type ObjectReader={get(key:string):Promise<Uint8Array|null>};
type IsolatedImageBackup=ObjectReader&{
 kind:'isolated-image-backup';
 putIfAbsent(key:string,bytes:Uint8Array):Promise<boolean>;
};

function matches(bytes:Uint8Array|null,length:number,hash:string){
 return !!bytes&&bytes.length===length&&createHash('sha256').update(bytes).digest('hex')===hash;
}

/** Copies only verified catalog variants; the generation manifest is issued after readback. */
export async function collectProductImageBackupPage(
 generation:string,siteId:string,library:ProductLibraryState,origin:ObjectReader,backup:IsolatedImageBackup,
 after:string|null=null,
):Promise<{entries:RestoreEntryV1[];nextAfter:string|null}>{
 if(!/^synthetic-[a-z0-9-]{1,90}$/.test(siteId)||!/^qa-[a-z0-9-]{1,64}$/.test(generation)||
    backup.kind!=='isolated-image-backup'||origin===backup)throw Error('PRODUCT_IMAGE_BACKUP_SCOPE');
 const inventory=productImageRestoreEntries(siteId,library).sort((a,b)=>a.key.localeCompare(b.key));
 if(after!==null&&!inventory.some(entry=>entry.key===after))throw Error('PRODUCT_IMAGE_BACKUP_CURSOR');
 const remaining=inventory.filter(entry=>after===null||entry.key.localeCompare(after)>0);
 const sizes=new Map(library.images.flatMap(image=>image.variants.map(variant=>[variant.key,variant.bytes] as const)));
 const entries:RestoreEntryV1[]=[];
 for(const entry of remaining.slice(0,16)){
  const length=sizes.get(entry.key);
  if(!length||!Number.isSafeInteger(length)||length>500_000)throw Error('PRODUCT_IMAGE_BACKUP_SIZE');
  const original=await origin.get(entry.key);
  if(!original||!matches(original,length,entry.sha256))throw Error('PRODUCT_IMAGE_BACKUP_SOURCE');
  const key=productImageGenerationKey(generation,entry.key);
  let copied=await backup.get(key);
  if(!copied){
   await backup.putIfAbsent(key,original);
   copied=await backup.get(key);
  }
  if(!matches(copied,length,entry.sha256))throw Error('PRODUCT_IMAGE_BACKUP_READBACK');
  entries.push({...entry,key});
 }
 return {entries,nextAfter:remaining.length>16?remaining[15].key:null};
}
