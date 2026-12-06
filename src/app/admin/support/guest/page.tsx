import Link from 'next/link';
import {notFound} from 'next/navigation';
import {guestSupportPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {GuestSupportWorkflow,type GuestWorkflow} from '@/components/admin/GuestSupportWorkflow';

const view='/admin/support/guest';
const jst=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'});
type Item={id:string;subject:string;createdAt:string};
type Detail=Item&{email:string;body:string;pictureCount:number};
export default async function Page({searchParams}:{searchParams:Promise<{id?:string;before?:string;cursor?:string}>}){
 if(!guestSupportPreviewEnabled())notFound();
 const params=await searchParams,{id,before,cursor}=params;
 if(id!==undefined&&!supportUuid(id)||Boolean(before)!==Boolean(cursor)||
  before&&(!supportUuid(cursor)||typeof before!=='string'||before.length>50||!Number.isFinite(Date.parse(before)))||
  id&&(before||cursor))notFound();
 const auth=await requireFreshLedgerOwner().catch(()=>null);
 if(!auth)return <main className="admin-card"><p>閲覧にはオーナーの二要素再認証が必要です。</p><Link href="/admin/security">二要素再認証へ</Link></main>;
 const {data,error}=await auth.db.rpc('sales_guest_support_owner_v1',{
  p_actor:auth.user.id,p_id:id??null,p_before:before??null,p_before_id:cursor??null,
 });
 if(error)return <main className="admin-card"><p role="alert">問い合わせを取得できません。</p></main>;
 if(id){
  if(!data)notFound();
  const item=data as Detail;
  const workflow=process.env.SALES_GUEST_SUPPORT_WORKFLOW_ENABLED==='true'?await auth.db.rpc('sales_guest_support_workflow_v1',{
   p_actor:auth.user.id,p_ticket:id,p_reauth:auth.reauthenticatedAt,p_session:auth.sessionId,
  }):null;
  return <main className="admin-card">
   <Link href={view}>ログイン前の問い合わせ一覧</Link>
   <h1>{item.subject}</h1><p>{jst.format(new Date(item.createdAt))}</p>
   <p>申告された返信先 {item.email}</p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{item.body}</p>
   {item.pictureCount>0&&<ul>{Array.from({length:item.pictureCount},(_,index)=><li key={index}>
    <a href={'/api/admin/guest-support/'+item.id+'/'+(index+1)}>添付画像 {index+1}を取得</a>
   </li>)}</ul>}
   {workflow?.error&&<p role="alert">対応履歴を取得できません。</p>}
   {workflow?.data&&<GuestSupportWorkflow ticket={item.id} key={workflow.data.revision} workflow={workflow.data as GuestWorkflow}/>}
  </main>;
 }
 const rows=data as Item[],last=rows.at(-1);
 return <main className="admin-card"><Link href="/admin/support">問い合わせ台帳</Link><h1>ログイン前の問い合わせ</h1>
  {rows.length?<ul>{rows.map(item=><li key={item.id}><Link href={view+'?id='+item.id}>{item.subject}</Link> {jst.format(new Date(item.createdAt))}</li>)}</ul>:
   <p>表示できる問い合わせはありません。</p>}
  {rows.length===20&&last&&<Link href={view+'?'+new URLSearchParams({before:last.createdAt,cursor:last.id})}>次のページ</Link>}
 </main>;
}
