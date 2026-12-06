import Link from 'next/link';
import { AdminDashboardClient } from "@/components/admin/operator/AdminPagesClient";
import { ledgerPreviewEnabled,operatorDirectoryPreviewEnabled } from "@/lib/service-ledger/config";
import {getOperatorAuth} from '@/lib/auth/operator';
import {createAdminDbClient} from '@/lib/supabase/admin';

const path='/admin/worklists/contracts';
const rate=(numerator:number|null,denominator:number)=>numerator===null||!denominator?'集計対象なし':
 (numerator/denominator).toLocaleString('ja-JP',{style:'percent',maximumFractionDigits:1});

export default async function AdminDashboardPage(){
 if(!operatorDirectoryPreviewEnabled())return <AdminDashboardClient ledgerMetricsEnabled={ledgerPreviewEnabled()} />;
 const auth=await getOperatorAuth();
 if(auth.status!=='ok')return <p role="alert">運営権限を確認してください。</p>;
 const {data,error}=await createAdminDbClient().rpc('sales_operator_dashboard_v1',{p_actor:auth.user.id});
 if(error||!data||!['owner','staff'].includes(data.role))return <p role="alert">台帳の集計を取得できません。</p>;
 const cards=[
  ['獲得契約累計',data.acquired,path],['契約中',data.active,path+'?state=ongoing'],['今月の新規契約',data.newThisMonth,path+'?state=monthly_new'],
  ['解約累計',data.ended,path+'?state=ended'],['今月の解約',data.endedThisMonth,path+'?state=monthly_ended'],['未収案件',data.arrears,'/admin/arrears'],
  ['解約案内の予約',data.reminders,path+'?state=reminder'],
  ['前月の契約継続率',data.retentionKept===null?'確認待ち':rate(data.retentionKept,data.retentionBase),path],
  ['契約中の未収案件率',rate(data.arrearsActive,data.active),'/admin/arrears'],
 ] as const;
 return <section className="admin-card"><h1>ダッシュボード</h1>
  <p>{data.role==='owner'?'全店舗の台帳':'担当店舗の台帳。獲得契約累計は獲得時の担当で集計します。'}</p>
  <div className="admin-stat-grid">{cards.map(([label,value,href])=><Link key={label} href={href} className="admin-card">
   <span>{label}</span><strong>{typeof value==='number'?value.toLocaleString('ja-JP'):value}</strong>
  </Link>)}</div>
 </section>;
}
