import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getOperatorAuth} from '@/lib/auth/operator';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {operatorDirectoryPreviewEnabled} from '@/lib/service-ledger/config';
import {MailReservationMonitor} from '@/components/admin/MailReservationMonitor';

const areas={
 contracts:{title:'顧客・契約一覧',states:{ongoing:'契約中・終了予定',active:'契約中',pending:'手続き中',cancellation_requested:'終了予定',
  ended:'終了',cancelled:'取消',monthly_new:'今月成立',monthly_ended:'今月終了',reminder:'解約案内予約あり'}},
 applications:{title:'申込一覧',states:{active:'有効',consumed:'成立処理済み',revoked:'無効化',expired:'期限切れ'}},
 domains:{title:'ドメイン一覧',states:{requested:'受付',approved:'内部承認済み',renewal_stopped:'更新停止'}},
 mail:{title:'メール履歴',states:{pending:'送信待ち',processing:'処理中',sent:'送信済み',failed:'失敗',unknown:'結果不明'}},
};
type Area=keyof typeof areas;
type Item={id:string;siteId:string;name:string;customerName:string|null;status:string;startsOn:string|null;minimumEndsOn:string|null;
 endsOn:string|null;reminderOn:string|null;publication:string;arrearsCount:number;arrearsYen:string;domainState:string|null;
 domain:string|null;mailKind:string|null;mailAt:string|null};
type Query={q?:string;state?:string;order?:string;after?:string;id?:string};

export default async function Page({params,searchParams}:{params:Promise<{area:string}>;searchParams:Promise<Query>}){
 if(!operatorDirectoryPreviewEnabled())notFound();
 const {area}=await params;if(!Object.hasOwn(areas,area))notFound();
 const definition=areas[area as Area],labels:Record<string,string>=definition.states;
 const input=await searchParams;
 const query=typeof input.q==='string'?input.q.trim().slice(0,100):'';
 const state=typeof input.state==='string'&&Object.hasOwn(labels,input.state)?input.state:'all';
 const order=input.order==='recent'?'recent':'name';
 const cursor=typeof input.after==='string'&&typeof input.id==='string'&&input.after.length<=200&&input.id.length<=128?
  {value:input.after,id:input.id}:null;
 const auth=await getOperatorAuth();
 if(auth.status!=='ok')notFound();
 const {data,error}=await createAdminDbClient().rpc('sales_operator_directory_v1',{p_actor:auth.user.id,p_area:area,p_query:query,
  p_state:state,p_order:order,p_after_value:cursor?.value??null,p_after_id:cursor?.id??null});
 if(error?.code==='42501')notFound();
 if(error||!data||!Array.isArray(data.items))return <p role="alert">一覧を取得できません。</p>;
 const path='/admin/worklists/'+area;
 const details=(item:Item)=>area==='applications'&&data.role==='owner'?'/admin/applications/'+encodeURIComponent(item.siteId):
  '/admin/ledger/'+encodeURIComponent(item.siteId)+(area==='domains'?'#ledger-domain-title':area==='mail'?'#ledger-mail':'');
 return <section className="admin-card"><h1>{definition.title}</h1>
  {area==='mail'&&data.role==='owner'&&<MailReservationMonitor/>}
  <form action={path}>
   <label>店舗名・契約者名・電話・メール <input type="search" name="q" maxLength={100} defaultValue={query}/></label>
   <label>状態 <select defaultValue={state} name="state"><option value="all">すべて</option>
    {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label>並び順 <select defaultValue={order} name="order"><option value="name">店舗名順</option><option value="recent">新しい順</option></select></label>
   <button className="admin-btn">検索</button>
  </form>
  <div className="admin-table-wrap"><table className="admin-table"><thead><tr>
   <th>店舗・契約者</th><th>状態</th>{area==='contracts'&&<><th>開始・終了</th><th>最低利用期間・案内</th><th>未収・ドメイン</th></>}
   {area==='domains'&&<th>選定ドメイン</th>}{area==='mail'&&<th>種類・登録時刻</th>}
  </tr></thead><tbody>{(data.items as Item[]).map(item=><tr key={item.id}>
   <td><Link href={details(item)}>{item.name}</Link>{item.customerName&&<div>{item.customerName}</div>}
    {area==='contracts'&&data.role==='owner'&&<Link href={'/admin/financial-report?site='+encodeURIComponent(item.id)}>店舗別売上・原価</Link>}</td>
   <td>{labels[item.status]??'確認が必要'}{area==='contracts'&&<div>{{published:'公開中',suspended:'停止中',draft:'非公開'}[item.publication]??'公開状態を確認'}</div>}</td>
   {area==='contracts'&&<><td>{item.startsOn??'—'}{item.endsOn&&' ～ '+item.endsOn}</td>
    <td>{item.minimumEndsOn??'—'}{item.reminderOn&&<div>案内予約 {item.reminderOn}</div>}</td>
    <td>{item.arrearsCount}件 ／ {BigInt(item.arrearsYen).toLocaleString('ja-JP')}円
     <div>{{requested:'受付',approved:'内部承認済み',renewal_stopped:'更新停止'}[item.domainState??'']??'ドメイン未登録'}</div></td></>}
   {area==='domains'&&<td>{item.domain??'未選定'}</td>}
   {area==='mail'&&<td>{item.mailKind} ／ {item.mailAt?new Date(item.mailAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}):'—'}</td>}
  </tr>)}</tbody></table></div>
  {!data.items.length&&<p>条件に合う店舗はありません。</p>}
  {data.next&&<Link href={path+'?'+new URLSearchParams({q:query,state,order,after:data.next.value,id:data.next.id})}>次の店舗を表示</Link>}
 </section>;
}
