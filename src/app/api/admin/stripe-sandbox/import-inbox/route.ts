import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {importStripeInboxPage} from '@/lib/service-ledger/stripe-inbox-import';
import {readStripeSandboxConfig} from '@/lib/service-ledger/stripe-sandbox-config';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 try{
  if(process.env.STRIPE_SANDBOX_INBOX_IMPORT_ENABLED!=='true')return reply({outcome:'disabled'},503);
  const config=readStripeSandboxConfig();
  const origin=process.env.STRIPE_INBOX_ORIGIN,secret=process.env.STRIPE_INBOX_READ_SECRET;
  if(!config||!origin||!secret)return reply({outcome:'disabled'},503);
  const input=await readOperatorJson(request,128);
  const after=input.after;
  if(Object.keys(input).length!==1||typeof after!=='number'||!Number.isSafeInteger(after)||after<0||after>=1e15){
   throw new OperatorInputError('受信記録の開始位置を確認してください。');
  }
  const {db}=await requireFreshLedgerOwner();
  const result=await importStripeInboxPage({origin,secret},after,async receipt=>{
   const {data,error}=await db.rpc('sales_record_stripe_inbox_v1',{
    p_account:config.accountId,p_event:receipt.eventId,p_type:receipt.type,p_object:receipt.objectId,
   });
   return !error&&data?.saved===true&&data.eventId===receipt.eventId&&typeof data.replayed==='boolean';
  });
  return reply({...result,testOnly:true});
 }catch(error){
  if(error instanceof CustomerAccessError||error instanceof OperatorInputError)return reply({outcome:'denied'},error.status);
  return reply({outcome:'unconfirmed'},503);
 }
}
