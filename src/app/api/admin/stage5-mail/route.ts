import {createHash} from 'node:crypto';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {dispatchMessage} from '@/lib/delivery/core';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {createTestMailRepositoryV1,dispatchIsolatedMailV1} from '@/lib/service-ledger/mail-dispatch-v1';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

const fixture='synthetic-stripe-notice-qa-20261207';
const auditAddress=(value:string)=>createHash('sha256').update(value).digest('hex')+'@approved-preview.invalid';
const email=/^[^\s<>@]+@[^\s<>@]+\.[a-z]{2,}$/i;
const reply=(outcome:string,status=200)=>Response.json({outcome,testOnly:true},{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 const env=process.env;
 if(!ledgerPreviewEnabled()||env.VERCEL_GIT_COMMIT_REF!=='verify/integrated-service-20261206'||
  env.SALES_STAGE5_MAIL_ENABLED!=='true')return reply('disabled',503);
 try{
  const {requestId,...extra}=await readOperatorJson(request,100);
  if(Object.keys(extra).length||!supportUuid(requestId))return reply('invalid',400);
  const {db,user}=await requireFreshLedgerOwner();
  const {SALES_STAGE5_MAIL_OUTBOX_ID:outboxId,SALES_STAGE5_MAIL_TO:to,SALES_STAGE5_MAIL_FROM:from,
   SALES_STAGE5_RESEND_API_KEY:key,SALES_STAGE5_MAIL_USAGE:usage}=env;
  if(!supportUuid(outboxId)||!to||!from||!email.test(to)||!email.test(from)||
   /\.invalid$/i.test(to)||/\.invalid$/i.test(from)||!/^re_[A-Za-z0-9_-]+$/.test(key??'')||
   !usage)return reply('disabled',503);
  const parts=/^(\d{1,3}):(\d{1,4}):(\d{13})$/.exec(usage);
  const now=Date.now();
  if(!parts||Number(parts[3])>now||now-Number(parts[3])>15*60_000)return reply('usage-unconfirmed',503);
  const kind=env.SALES_STAGE5_MAIL_KIND??'contract_confirmed';
  const warning=kind==='operations_warning';
  if(kind!=='contract_confirmed'&&!warning)return reply('disabled',503);
  if(warning&&(env.VERCEL_PROJECT_ID!=='prj_0gYnSB9xPMExdtPuthfykVE95GF3'||
   from!=='no-reply@mail.saku-page.com'))return reply('disabled',503);
  const dispatchId=warning?outboxId:requestId;
  const {data,error}=await db.from('sales_mail_outbox').select('kind,payload')
   .eq('id',outboxId).eq('site_id',fixture).maybeSingle();
  if(error||data?.kind!==kind||data.payload?.testOnly!==true||
   (warning&&data.payload?.warningCode!=='preview_db_capacity_threshold'))return reply('unavailable',409);
  const repository=createTestMailRepositoryV1(db,{actorId:user.id,outboxId,requestId:dispatchId,quota:{
   dayLimit:80,monthLimit:2400,externalDay:Number(parts[1]),externalMonth:Number(parts[2]),checkedAt:new Date(now).toISOString(),
  }});
  // The existing ledger binds the synthetic envelope before contacting the provider.
  const outcome=await dispatchIsolatedMailV1(repository,{
   kind:'isolated-test',
   async send(message,id){
    const result=await dispatchMessage({channel:'email',recipient:to,subject:message.subject,text:message.text,id},
     {NODE_ENV:env.NODE_ENV,RESEND_API_KEY:key,DEMO_EMAIL_FROM:from});
    if(result.status==='accepted'&&supportUuid(result.providerId))return {state:'accepted',id:result.providerId};
    if(result.status==='failed')return {state:'rejected',code:'PROVIDER_REJECTED'};
    return {state:'unknown'};
   },
  },dispatchId,{
   from:auditAddress(from),to:auditAddress(to),
   subject:warning?'SAKUPAGE 検証用 DB容量警告':'SAKUPAGE 検証用 契約成立通知',
   text:warning?'検証用の値でDB容量が80％に達した場合の通知試験です。実際のDB使用量に対する警告ではありません。':
    '架空店舗のテスト契約が成立しました。このメールはPreviewの通知配信試験です。',
   testOnly:true,
  });
  return reply(outcome.outcome,outcome.outcome==='unknown'?503:outcome.outcome==='deferred'?429:200);
 }catch(error){
  return reply('unconfirmed',error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);
 }
}
