'use client';
import {useEffect,useState} from 'react';
type Item={id:string;kind:string;state:string;createdAt:string};
type Page={items:Item[];next:{before:string;id:string}|null};
const labels:Record<string,string>={pending:'送信待ち',processing:'処理中',sent:'送信受付済み',failed:'失敗',unknown:'結果確認中'};
const kinds:Record<string,string>={contract_confirmed:'契約確認',cancellation:'解約受付',cancellation_reminder:'解約可能月のご案内',new_inquiry:'新規問い合わせ',support_reply:'問い合わせ返信',suspend:'公開停止事前通知',force_end:'強制解約事前通知',content_retention_notice:'HP内容・写真の削除予告'};
export function LedgerMailQueue({siteId}:{siteId:string}){
 const [page,setPage]=useState<Page|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),endpoint='/api/service-ledger/'+encodeURIComponent(siteId)+'/mail';
 useEffect(()=>{let active=true;const abort=new AbortController();void fetch(endpoint,{cache:'no-store',credentials:'same-origin',signal:abort.signal}).then(async r=>{const b=await r.json();if(!r.ok||b.siteId!==siteId||!Array.isArray(b.items))throw Error();if(active)setPage(b);}).catch(()=>{if(active)setError('送信待ちの記録を取得できません。');});return()=>{active=false;abort.abort();};},[endpoint,siteId]);
 async function more(){if(!page?.next||busy)return;setBusy(true);try{const r=await fetch(endpoint+'?'+new URLSearchParams(page.next),{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)}),b=await r.json();if(!r.ok||b.siteId!==siteId||!Array.isArray(b.items))throw Error();setPage({...b,items:[...page.items,...b.items]});setError('');}catch{setError('続きの取得に失敗しました。');}finally{setBusy(false);}}
 return <section className="admin-card"><h2>メール送信待ち・処理状況</h2><p>Preview検証用。実送信は未接続です。送信待ち登録はメール到達を意味しません。宛先・本文・内部キーは表示しません。</p>{error&&<p role="alert">{error}</p>}{!page&&!error&&<p>読み込み中…</p>}{page?.items.length===0&&<p>記録はありません。</p>}<ul>{page?.items.map(item=><li key={item.id}>{kinds[item.kind]??'サービス通知'} — {labels[item.state]??'状態確認中'} <time>{new Date(item.createdAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}</time></li>)}</ul>{page?.next&&<button disabled={busy} onClick={()=>void more()}>以前の記録</button>}</section>;
}
