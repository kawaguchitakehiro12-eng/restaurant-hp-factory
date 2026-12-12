import 'server-only';
import {Stage5MailTrial} from './Stage5MailTrial';
import {createAdminDbClient} from '@/lib/supabase/admin';

function count(value:{count:number|null;error:unknown}){
 if(value.error||value.count===null||!Number.isSafeInteger(value.count)||value.count<0)throw Error('MAIL_COUNT_UNAVAILABLE');
 return value.count;
}
function quota(value:string|undefined,maximum:number){
 if(!value||!/^\d{1,4}$/.test(value))return null;
 const limit=Number(value);
 return limit>=1&&limit<=maximum?limit:null;
}

async function readReservations(){
 const now=new Date(),day=now.toISOString().slice(0,10),month=day.slice(0,7);
 const end=now.toISOString(),start=month+'-01T00:00:00.000Z';
 try{
  const db=createAdminDbClient();
  const rows=()=>db.from('sales_mail_dispatches').select('id',{count:'exact',head:true}).gte('created_at',start).lte('created_at',end);
  const [dayResult,monthResult,unresolvedResult,pendingResult]=await Promise.all([
   rows().gte('created_at',day+'T00:00:00.000Z'),rows(),rows().in('state',['claimed','unknown']),
   db.from('sales_mail_outbox').select('id',{count:'exact',head:true}).eq('state','pending').eq('payload->>testOnly','true'),
  ]);
  return {today:count(dayResult),thisMonth:count(monthResult),unresolved:count(unresolvedResult),pending:count(pendingResult)};
 }catch{return null;}
}

/** Only invoked after the owner-only worklist RPC has verified the current actor. */
export async function MailReservationMonitor(){
 const totals=await readReservations();
 if(!totals)return <p role="status">テスト送信の予約件数を確認できません。</p>;
 const {today,thisMonth,unresolved,pending}=totals;
 const dayLimit=quota(process.env.SALES_MAIL_MONITOR_DAY_LIMIT,100),monthLimit=quota(process.env.SALES_MAIL_MONITOR_MONTH_LIMIT,3000);
 const projectedDay=today+pending,projectedMonth=thisMonth+pending;
 const dailyWarning=Math.min(80,Math.ceil((dayLimit??100)*0.8));
 const monthlyWarning=Math.min(2400,Math.ceil((monthLimit??3000)*0.8));
 const near=projectedDay>=dailyWarning||projectedMonth>=monthlyWarning;
 return <section>
   <h2>テスト送信の予約状況</h2>
   <dl>
    <dt>当日（UTC）</dt><dd>{today}件{dayLimit===null?'':' / '+dayLimit+'件'}</dd>
    <dt>当月（UTC）</dt><dd>{thisMonth}件{monthLimit===null?'':' / '+monthLimit+'件'}</dd>
    <dt>テスト送信待ち</dt><dd>{pending}件</dd>
    <dt>当月の処理中・結果不明</dt><dd>{unresolved}件</dd>
   </dl>
   {near&&<p role="alert">待機中のテスト通知を含めると、日次{dailyWarning}件または月次{monthlyWarning}件の警告基準に達する見込みです。</p>}
   {process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
    process.env.SALES_STAGE5_MAIL_ENABLED==='true'&&<Stage5MailTrial warning={process.env.SALES_STAGE5_MAIL_KIND==='operations_warning'}/>}
   <p>メール事業者の総使用量と請求額は、別途事業者の明細で確認します。</p>
 </section>;
}
