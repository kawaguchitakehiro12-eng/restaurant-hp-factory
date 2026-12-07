import 'server-only';
import {createHash} from 'node:crypto';
import type {stageImageBackupRestorePageV1} from '@/lib/service-ledger/isolated-restore-v1';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {isolatedProductBackupStorage,isolatedRestoreSite} from './product-backup-storage';

type Target=Parameters<typeof stageImageBackupRestorePageV1>[4];
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};

export function createIsolatedImageRestoreTarget(actor:string,db:Db,origin:string,secret:string,transport:typeof fetch=fetch):Target{
 if(!supportUuid(actor))throw Error('RESTORE_ACTOR');
 const storage=isolatedProductBackupStorage(origin,secret,transport);
 async function record(site:string,generation:string,action:'stage'|'finish',offset:number|null,entries:unknown,catalog:unknown){
  if(site!==isolatedRestoreSite)throw Error('PRODUCT_BACKUP_SCOPE');
  const {data,error}=await db.rpc('hp_image_restore_stage_v1',{p_actor:actor,p_site:site,p_generation:generation,
   p_action:action,p_offset:offset,p_entries:entries,p_catalog:catalog});
  if(error||data!==true)throw Error('RESTORE_CATALOG_UNCONFIRMED');
 }
 return {
  kind:'isolated-fixture',
  async readFixture(entry){
   const bytes=await storage.backup.get(entry.key);
   if(!bytes)throw Error('RESTORE_IMAGE_MISSING');
   return bytes;
  },
  async stagePage({siteId,generation,offset,objects}){
   if(siteId!==isolatedRestoreSite)throw Error('PRODUCT_BACKUP_SCOPE');
   for(const {entry,bytes} of objects){
    if(entry.hpId!==siteId||!entry.key.startsWith('generations/'+generation+'/'))throw Error('PRODUCT_BACKUP_SCOPE');
    let retained=await storage.staged.get(entry.key);
    if(!retained){
     await storage.staged.putIfAbsent(entry.key,bytes);
     retained=await storage.staged.get(entry.key);
    }
    if(!retained||createHash('sha256').update(retained).digest('hex')!==entry.sha256)throw Error('RESTORE_STAGED_INTEGRITY');
   }
   await record(siteId,generation,'stage',offset,objects.map(object=>object.entry),null);
  },
  async finish({siteId,generation,expected,library}){
   await record(siteId,generation,'finish',null,expected,library);
  },
 };
}
