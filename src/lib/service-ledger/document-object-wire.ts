export const documentObjectKey=/^private-documents\/[a-f0-9]{64}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9]{64}\.pdf$/;
const stage5GenerationPrefix=/^generations\/qa-[a-z0-9-]{1,64}\//;
const stage5MediaKey=/^sites\/synthetic-hp-customer-qa-20261206\/[a-f0-9-]{36}\.webp$/;
const stage5PublicationKey=/^published\/(synthetic-hp-customer-qa-20261206|synthetic-stripe-notice-qa-20261207)\.json$/;
export function stage5BackupObjectKey(key:string){
 const prefix=key.match(stage5GenerationPrefix)?.[0];
 if(!prefix)return false;
 const object=key.slice(prefix.length);
 return object==='database.json'||object==='manifest.json'||stage5MediaKey.test(object)||
  stage5PublicationKey.test(object)||documentObjectKey.test(object);
}
export const documentObjectLimit=10_000_000;
export const documentBackupObjectLimit=documentObjectLimit+28;

export async function documentObjectBytes(message:Request|Response,limit=documentObjectLimit){
 const declared=message.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit))throw Error('DOCUMENT_OBJECT_SIZE');
 const reader=message.body?.getReader();
 if(!reader)return new Uint8Array();
 const chunks:Uint8Array[]=[];
 let size=0;
 try{
  for(;;){
   const chunk=await reader.read();
   if(chunk.done)break;
   size+=chunk.value.length;
   if(size>limit){await reader.cancel();throw Error('DOCUMENT_OBJECT_SIZE');}
   chunks.push(chunk.value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);
 let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return bytes;
}
