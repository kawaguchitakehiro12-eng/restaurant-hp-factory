import {readStripeSandboxEvent} from '../../src/lib/service-ledger/stripe-sandbox-events';
import {verifyControl} from '../../src/lib/media/control-auth';

type Receipt={eventId:string;type:string;objectId:string};
type Statement={
 bind(...values:string[]):Statement;
 run():Promise<{success:boolean}>;
 first<T>():Promise<T|null>;
 all<T>():Promise<{success:boolean;results:T[]}>;
};
type Env={
 STRIPE_INBOX_ENABLED?:string;
 STRIPE_TEST_WEBHOOK_SECRET?:string;
 STRIPE_INBOX_READ_SECRET?:string;
 STRIPE_INBOX?:{prepare(sql:string):Statement};
};

export default {async fetch(request:Request,env:Env){
 const reply=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
 const url=new URL(request.url);
 const page=/^\/internal\/stripe-inbox\/after\/(0|[1-9][0-9]{0,14})$/.exec(url.pathname);
 if(page&&!url.search){
  if(request.method!=='GET')return reply(405);
  const db=env.STRIPE_INBOX,secret=env.STRIPE_INBOX_READ_SECRET;
  if(env.STRIPE_INBOX_ENABLED!=='true'||!db||!secret)return reply(503);
  if(request.body||!await verifyControl(request,new Uint8Array(),secret))return reply(403);
  try{
   const data=await db.prepare('SELECT rowid AS cursor, event_id AS eventId, event_type AS type, object_id AS objectId FROM stripe_sandbox_inbox WHERE rowid > CAST(? AS INTEGER) ORDER BY rowid LIMIT 20')
    .bind(page[1]).all<Receipt & {cursor:number}>();
   if(!data.success)return reply(503);
   return Response.json({events:data.results},{headers:{'Cache-Control':'private, no-store'}});
  }catch{return reply(503);}
 }
 if(url.pathname!=='/api/internal/stripe-sandbox/webhook'||url.search)return reply(404);
 if(request.method!=='POST')return reply(405);
 const secret=env.STRIPE_TEST_WEBHOOK_SECRET,db=env.STRIPE_INBOX;
 if(env.STRIPE_INBOX_ENABLED!=='true'||!secret||!db)return reply(503);
 const signature=request.headers.get('stripe-signature');
 if(!signature||signature.length>4096||!request.body)return reply(400);
 const limit=1_000_000;
 if(Number(request.headers.get('content-length'))>limit)return reply(413);
 const reader=request.body.getReader();
 let event:Receipt;
 try{
  const chunks:Uint8Array[]=[];
  let size=0;
  for(;;){
   const part=await reader.read();
   if(part.done)break;
   size+=part.value.byteLength;
   if(size>limit){await reader.cancel().catch(()=>{});return reply(413);}
   chunks.push(part.value);
  }
  const raw=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.byteLength;}
  event=readStripeSandboxEvent(raw,signature,secret,Date.now()/1000);
 }catch{return reply(400);}
 finally{reader.releaseLock();}
 try{
  const saved=await db.prepare('INSERT INTO stripe_sandbox_inbox(event_id,event_type,object_id) VALUES (?,?,?) ON CONFLICT(event_id) DO NOTHING')
   .bind(event.eventId,event.type,event.objectId).run();
  if(!saved.success)return reply(503);
  const row=await db.prepare('SELECT event_type AS type, object_id AS objectId FROM stripe_sandbox_inbox WHERE event_id=?')
   .bind(event.eventId).first<Pick<Receipt,'type'|'objectId'>>();
  if(!row)return reply(503);
  return reply(row.type===event.type&&row.objectId===event.objectId?204:409);
 }catch{return reply(503);}
}};
