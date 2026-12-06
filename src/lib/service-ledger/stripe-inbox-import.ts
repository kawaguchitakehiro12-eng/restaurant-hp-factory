import 'server-only';
import {signControl} from '@/lib/media/control-auth';
import {sandboxReceiptType,readStripeSandboxEvent} from './stripe-sandbox-events';
type Receipt=Pick<ReturnType<typeof readStripeSandboxEvent>,'eventId'|'type'|'objectId'>&{cursor:number};
type Save=(receipt:Receipt)=>Promise<boolean>;

/** Caller persists the returned cursor only after the entire page has durable receipts. */
export async function importStripeInboxPage(
 config:{origin:string;secret:string},after:number,save:Save,request:typeof fetch=fetch,
){
 if(!Number.isSafeInteger(after)||after<0||after>=1e15||
  !/^https:\/\/sakupage-stripe-inbox-qa\.[a-z0-9-]+\.workers\.dev$/.test(config.origin)){
  throw Error('STRIPE_INBOX_IMPORT_TARGET');
 }
 const path='/internal/stripe-inbox/after/'+after,time=String(Date.now());
 const signature=await signControl('GET',path,time,new Uint8Array(),config.secret);
 const response=await request(config.origin+path,{redirect:'error',cache:'no-store',
  headers:{'x-media-time':time,'x-media-signature':signature},signal:AbortSignal.timeout(10000)});
 if(!response.ok||!response.body)throw Error('STRIPE_INBOX_IMPORT_RESPONSE');
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let bytes=0,text='';
 try{
  for(;;){
   const part=await reader.read();
   if(part.done)break;
   bytes+=part.value.byteLength;
   if(bytes>20_000){await reader.cancel().catch(()=>{});throw Error('STRIPE_INBOX_IMPORT_RESPONSE');}
   text+=decoder.decode(part.value,{stream:true});
  }
 }finally{reader.releaseLock();}
 const body=JSON.parse(text+decoder.decode());
 if(!Array.isArray(body?.events)||body.events.length>20)throw Error('STRIPE_INBOX_IMPORT_RESPONSE');
 let cursor=after;
 const events:Receipt[]=[];
 for(const row of body.events){
  if(!sandboxReceiptType(row?.type,row?.objectId)||!Number.isSafeInteger(row.cursor)||row.cursor<=cursor||row.cursor>=1e15||
   typeof row.eventId!=='string'||!/^evt_[A-Za-z0-9]{1,100}$/.test(row.eventId)||
   typeof row.objectId!=='string'){
   throw Error('STRIPE_INBOX_IMPORT_RECEIPT');
  }
  events.push({cursor:row.cursor,eventId:row.eventId,type:row.type,objectId:row.objectId});
  cursor=row.cursor;
 }
 for(const event of events)if(!await save(event))throw Error('STRIPE_INBOX_IMPORT_SAVE');
 return {cursor,imported:events.length};
}
