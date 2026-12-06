import 'server-only';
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
  const [dayResult,monthResult,unresolvedResult]=await Promise.all([
   rows().gte('created_at',day+'T00:00:00.000Z'),rows(),rows().in('state',['claimed','unknown']),
  ]);
  return {today:count(dayResult),thisMonth:count(monthResult),unresolved:count(unresolvedResult)};
 }catch{return null;}
}

/** Only invoked after the owner-only worklist RPC has verified the current actor. */
export async function MailReservationMonitor(){
 const totals=await readReservations();
 if(!totals)return <p role="status">テスト送信の予約件数を確認できません。</p>;
 const {today,thisMonth,unresolved}=totals;
 const dayLimit=quota(process.env.SALES_MAIL_MONITOR_DAY_LIMIT,100),monthLimit=quota(process.env.SALES_MAIL_MONITOR_MONTH_LIMIT,3000);
 const near=dayLimit!==null&&today*5>=dayLimit*4||monthLimit!==null&&thisMonth*5>=monthLimit*4;
 return <section>
   <h2>テスト送信の予約状況</h2>
   <dl>
    <dt>当日（UTC）</dt><dd>{today}件{dayLimit===null?'':' / '+dayLimit+'件'}</dd>
    <dt>当月（UTC）</dt><dd>{thisMonth}件{monthLimit===null?'':' / '+monthLimit+'件'}</dd>
    <dt>当月の処理中・結果不明</dt><dd>{unresolved}件</dd>
   </dl>
   {near&&<p role="alert">テスト送信予約が監視上限の80%に達しました。</p>}
   <p>メール事業者の総使用量と請求額は、別途事業者の明細で確認します。</p>
 </section>;
}
