import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getOperatorAuth} from '@/lib/auth/operator';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {arrearsOperationsPreviewEnabled} from '@/lib/service-ledger/config';

const categories={all:'全件',minimum:'最低利用期間中',remind:'督促対象',suspend:'公開停止対象',force_end:'強制解約対象',ended:'契約終了'} as const;
type Row={id:string;name:string;count:number;amount:string;oldest:string;startsOn:string;endsOn:string|null;publication:string;category:keyof typeof categories};
const yen=(amount:string)=>BigInt(amount).toLocaleString('ja-JP')+'円';
const labels:Record<string,string>={draft:'非公開',published:'公開中',suspended:'停止中'};
const filters=['all','minimum','suspend','force_end','ended'] as const;

export default async function Page({searchParams}:{searchParams:Promise<{filter?:string;after?:string}>}){
 if(!arrearsOperationsPreviewEnabled())notFound();
 const auth=await getOperatorAuth();
 if(auth.status!=='ok')notFound();
 const input=await searchParams;
 const filter=filters.find(value=>value===input.filter)??'all';
 const after=typeof input.after==='string'&&input.after.length<=128?input.after:null;
 const {data,error}=await createAdminDbClient().rpc('sales_arrears_index_v1',{p_actor:auth.user.id,p_filter:filter,p_after:after});
 if(error||!data||!Array.isArray(data.items))return <p role="alert">未収台帳を取得できません。</p>;
 const rows=data.items as Row[];
 return <section className="admin-card"><h1>未収管理</h1>
  <nav aria-label="未収の絞り込み">{filters.map(key=><Link key={key} href={'/admin/arrears?filter='+key} className="admin-btn" aria-current={filter===key?'page':undefined}>{categories[key]}</Link>)}</nav>
  <p>{data.count}店舗・正式未収 {yen(data.amount)}</p>
  <p>公開停止対象 {data.suspendCount}店舗 ／ 強制解約対象 {data.forceEndCount}店舗</p>
  <div className="admin-table-wrap"><table className="admin-table"><thead><tr>
   <th>店舗</th><th>契約開始・終了</th><th>未収件数・残額</th><th>最古の利用月</th><th>公開状態・区分</th>
  </tr></thead><tbody>{rows.map(row=><tr key={row.id}>
   <td><Link href={'/admin/ledger/'+encodeURIComponent(row.id)}>{row.name}</Link></td>
   <td>{row.startsOn}{row.endsOn&&<> ～ {row.endsOn}</>}</td><td>{row.count}件・{yen(row.amount)}</td>
   <td>{row.oldest.slice(0,7)}</td><td>{labels[row.publication]??'確認が必要'}／{categories[row.category]}</td>
  </tr>)}</tbody></table></div>
  {!rows.length&&<p>該当する未収はありません。</p>}
  {data.nextAfter&&<Link href={'/admin/arrears?'+new URLSearchParams({filter,after:data.nextAfter})}>次の店舗を表示</Link>}
 </section>;
}
