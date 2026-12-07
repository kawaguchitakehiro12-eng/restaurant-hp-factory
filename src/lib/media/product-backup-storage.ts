import 'server-only';
import {createHash} from 'node:crypto';
import {HttpObjects} from './http-objects';

export const isolatedRestoreSite='synthetic-hp-customer-qa-20261206';
const generationKey=/^generations\/qa-[a-z0-9-]{1,64}\/sites\/synthetic-hp-customer-qa-20261206\/[a-z0-9-]{36}\.webp$/;

function storageId(key:string,namespace:'backup'|'staged'){
 if(!generationKey.test(key))throw Error('PRODUCT_BACKUP_SCOPE');
 return createHash('sha256').update('saku-product-image-v1:'+namespace+':'+key).digest('hex');
}

/** Generation and restored objects live in separate private namespaces. */
export function isolatedProductBackupStorage(origin:string,secret:string,transport:typeof fetch=fetch){
 if(!/^https:\/\/sakupage-media-editor-qa\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error('MEDIA_EDITOR_ORIGIN');
 const objects=new HttpObjects(origin,secret,transport);
 function namespace(kind:'backup'|'staged'){
  return {
   kind:'isolated-image-backup' as const,
   async get(key:string){
    const bytes=await objects.readProductBackup(storageId(key,kind));
    if(bytes&&bytes.length>500000)throw Error('PRODUCT_BACKUP_SIZE');
    return bytes;
   },
   async putIfAbsent(key:string,bytes:Uint8Array){
    if(bytes.length<12||bytes.length>500000)throw Error('PRODUCT_BACKUP_SIZE');
    return objects.putProductBackupIfAbsent(storageId(key,kind),bytes);
   },
  };
 }
 return {backup:namespace('backup'),staged:namespace('staged')};
}
