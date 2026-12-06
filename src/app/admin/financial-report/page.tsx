import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getOperatorAuth} from '@/lib/auth/operator';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {operatorDirectoryPreviewEnabled} from '@/lib/service-ledger/config';
import {todayJst} from '@/lib/operations/model';
import {DomainAnnualCostEntry,FinancialCostEntry} from '@/components/admin/FinancialCostEntry';

const month=/^20\d{2}-(0[1-9]|1[0-2])$/;
function lastDay(monthValue:string){const [year,value]=monthValue.split('-').map(Number);return new Date(Date.UTC(year,value,0)).toISOString().slice(0,10);}
function monthAgo(monthValue:string,offset:number){
 const [year,value]=monthValue.split('-').map(Number);
 return new Date(Date.UTC(year,value-1-offset,1)).toISOString().slice(0,7);
}
const yen=(value:string|null)=>value===null?'記録未確定':BigInt(value).toLocaleString('ja-JP')+'円';

export default async function Page({searchParams}:{searchParams:Promise<{from?:string;to?:string;site?:string}>}){
 if(!operatorDirectoryPreviewEnabled())notFound();
 const auth=await getOperatorAuth();
 if(auth.status!=='ok')notFound();
 const input=await searchParams,current=todayJst().slice(0,7);
 const from=typeof input.from==='string'&&month.test(input.from)?input.from:current;
 const to=typeof input.to==='string'&&month.test(input.to)?input.to:current;
 const site=typeof input.site==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(input.site)?input.site:null;
 const {data,error}=await createAdminDbClient().rpc('sales_financial_report_v1',{
  p_actor:auth.user.id,p_from:from+'-01',p_to:lastDay(to),p_site:site,
 });
 if(error?.code==='42501')notFound();
 const rows=data?[
  ['利用月の税別請求売上（減額前）',yen(data.billedNetYen)],['正式未収残額',yen(data.arrearsYen)],
  ['確定入金',yen(data.receivedYen)],['確定返金',yen(data.refundedYen)],['入金・返金差引後',yen(data.netReceivedYen)],['記録済み実績原価',yen(data.recordedCostYen)],
  ['推定原価',yen(data.estimatedCostYen)],['記録済み実支出',yen(data.recordedExpenseYen)],
  ['記録済み原価でのサービス利益',yen(data.profitYen)],
  ['記録済み原価での利益率',data.marginBps===null?'記録未確定':(Number(data.marginBps)/100).toLocaleString('ja-JP',{maximumFractionDigits:2})+'%'],
 ]:[];
 return <section className="admin-card"><h1>売上・原価</h1>
  <p>売上と原価は利用月、入金・返金と実支出は台帳の日付（日本時間）で集計します。</p>
  <nav aria-label="集計期間">{[[0,'当月'],[2,'3か月'],[5,'6か月'],[11,'1年']].map(([offset,label])=>
   <Link className="admin-btn" key={label} href={'/admin/financial-report?'+new URLSearchParams({
    from:monthAgo(current,Number(offset)),to:current,...(site?{site}:{}),
   })}>{label}</Link>)}</nav>
  <form action="/admin/financial-report">
   <label>開始月 <input name="from" type="month" defaultValue={from} required/></label>
   <label>終了月 <input name="to" type="month" defaultValue={to} required/></label>
   {site&&<input type="hidden" name="site" value={site}/>}
   <button className="admin-btn">集計</button>
  </form>
  {site&&<p>店舗別集計 <Link href="/admin/financial-report">全店舗を集計</Link></p>}
  {error||!data?<p role="alert">集計を取得できません。開始・終了月と集計期間を確認してください。</p>:
   <><dl>{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {data.adjustedCount>0&&<p>減額のある請求が{data.adjustedCount}件あります。税別訂正額を確認するまで利益・利益率を保留します。</p>}</>}
  <FinancialCostEntry key={site??'all'} site={site} month={to}/>
  {site&&/^synthetic-[a-zA-Z0-9_-]{1,90}$/.test(site)&&process.env.SALES_COST_SOURCES_ENABLED==='true'&&<DomainAnnualCostEntry key={'domain:'+site} site={site}/>}
 </section>;
}
