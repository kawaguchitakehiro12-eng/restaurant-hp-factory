import Link from 'next/link';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';

async function readStatus(){
 try{
  const {user,db,reauthenticatedAt,sessionId}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_image_recovery_status_v1',{
   p_actor:user.id,p_reauth:reauthenticatedAt,p_session:sessionId,
  });
  if(error)return {status:'unavailable'} as const;
  if(data===null)return {status:'clear'} as const;
  if(!supportUuid(data?.id)||(data.kind!=='reclaim'&&data.kind!=='restore')||
   (data.state!=='running'&&data.state!=='unknown')||typeof data.createdAt!=='string'||
   !Number.isFinite(Date.parse(data.createdAt)))return {status:'unavailable'} as const;
  return {status:'held',id:data.id,kind:data.kind,state:data.state,createdAt:new Date(data.createdAt)} as const;
 }catch{return {status:'unavailable'} as const;}
}

export async function ImageRecoveryStatus(){
 const result=await readStatus();
 return <section>
  <h2>画像の削除・復元の排他状態</h2>
  {result.status==='clear'&&<p>開始済み・結果未確定の処理はありません。</p>}
  {result.status==='unavailable'&&<p role="alert">排他状態を確認できません。<Link href="/admin/security">オーナー再認証</Link>と接続先を確認してください。</p>}
  {result.status==='held'&&<>
   <p role="alert">{result.kind==='restore'?'復元':'削除準備'} {result.state==='unknown'?'結果不明':'開始済み・終了未確認'}</p>
   <p>実行ID <code>{result.id}</code></p>
   <p>開始 <time dateTime={result.createdAt.toISOString()}>
    {result.createdAt.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}</time>（日本時間）</p>
  </>}
 </section>;
}
