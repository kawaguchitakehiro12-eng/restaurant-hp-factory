import {createAdminDbClient} from '@/lib/supabase/admin';
import {readStripeSandboxConfig,readStripeSandboxWebhookSecret} from '@/lib/service-ledger/stripe-sandbox-config';
import {readStripeSandboxEvent} from '@/lib/service-ledger/stripe-sandbox-events';

const limit=1_000_000;
const reply=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 try{
  const secret=readStripeSandboxWebhookSecret();
  if(!secret)return reply(503);
  const config=readStripeSandboxConfig();
  if(!config)return reply(503);
  const signature=request.headers.get('stripe-signature');
  if(!signature||signature.length>4096)return reply(400);
  if(Number(request.headers.get('content-length'))>limit)return reply(413);
  const reader=request.body?.getReader();
  if(!reader)return reply(400);
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
   for(;;){
    const part=await reader.read();
    if(part.done)break;
    size+=part.value.length;
    if(size>limit){await reader.cancel().catch(()=>{});return reply(413);}
    chunks.push(part.value);
   }
  }finally{reader.releaseLock();}
  let event;
  try{event=readStripeSandboxEvent(Buffer.concat(chunks),signature,secret,Date.now()/1000);}
  catch{return reply(400);}
  const {data,error}=await createAdminDbClient().rpc('sales_record_stripe_inbox_v1',{
   p_account:config.accountId,p_event:event.eventId,p_type:event.type,p_object:event.objectId,
  });
  if(error?.code==='PT409')return reply(409);
  if(error||data?.saved!==true||data.eventId!==event.eventId||typeof data.replayed!=='boolean')return reply(503);
  return reply(204);
 }catch{return reply(503);}
}
