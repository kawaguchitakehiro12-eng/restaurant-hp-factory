export const documentObjectKey=/^private-documents\/[a-f0-9]{64}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9]{64}\.pdf$/;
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
