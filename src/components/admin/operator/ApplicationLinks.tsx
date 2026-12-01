'use client';
import {useRef,useState} from 'react';
import Link from 'next/link';
type ApplicationLink={id:string;email:string;issuedAt:string;expiresAt:string;revokedAt:string|null;consumedAt:string|null;expired:boolean};
export function ApplicationLinks({siteId,initialLinks}:{siteId:string;initialLinks:ApplicationLink[]}){
 const [links,setLinks]=useState(initialLinks),[email,setEmail]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[issued,setIssued]=useState(''),[confirm,setConfirm]=useState<string|null>(null);const flight=useRef(false);
 const endpoint='/api/service-ledger/'+encodeURIComponent(siteId)+'/applications';
 async function reload(){const r=await fetch(endpoint,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error();const b=await r.json();setLinks(b.data);}
 async function send(action:'issue'|'revoke',id?:string){if(flight.current)return;flight.current=true;setBusy(true);setIssued('');setMessage('');
  try{const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,requestId:crypto.randomUUID(),...(action==='issue'?{email}:{id})}),signal:AbortSignal.timeout(15000)}),b=await r.json();
   if(!r.ok){setMessage(b.error??'結果を確認できません。');return;}
   if(action==='issue'&&typeof b.applicationPath==='string'&&/^\/application#application=[A-Za-z0-9_-]{43}$/.test(b.applicationPath)){setIssued(window.location.origin+b.applicationPath);setMessage('申込URLを発行しました。宛先本人へ手動で共有してください。契約は未成立です。');}else setMessage('申込URLを無効化しました。');
   setConfirm(null);try{await reload();}catch{setMessage(m=>m+' 一覧の再取得に失敗しました。URL操作を再送せず、状態を再取得してください。');}
  }catch{setMessage('操作結果が不明です。自動再送はしません。状態を再取得し、必要な場合だけ改めて発行してください。再発行すると旧URLは無効になります。');}finally{flight.current=false;setBusy(false);}
 }
 return <section className="admin-card" style={{padding:24,maxWidth:900}}><h1>専用申込URL</h1><p>営業デモ共有URLとは別の、発行から30日間有効なURLです。新しく発行すると旧URLは無効になります。契約成立後の再利用はできません。</p><p>Previewの架空検証専用です。発行・無効化には5分以内の二要素再認証が必要です。実メールの送信・実契約は行いません。</p><Link href="/admin/security">二要素再認証へ</Link>
 <form onSubmit={e=>{e.preventDefault();void send('issue');}} style={{display:'grid',gap:12,marginTop:20}}><label>申込者の認証済みメールアドレス<input className="admin-form-input" type="email" maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label><button className="admin-btn admin-btn--primary" disabled={busy||!email.trim()}>新しい申込URLを発行</button></form>
 {issued&&<div style={{marginTop:16}}><p>URLはこの画面でのみ確認できます。再取得はできません。</p><input aria-label="発行した申込URL" className="admin-form-input" type="text" readOnly value={issued}/><button type="button" className="admin-btn" onClick={()=>{void navigator.clipboard.writeText(issued).then(()=>setMessage('申込URLをコピーしました。'),()=>setMessage('コピーできません。URL欄を選択してコピーしてください。'));}}>URLをコピー</button></div>}
 <p role="status" aria-live="polite">{message}</p><button className="admin-btn" disabled={busy} onClick={()=>void reload().then(()=>setMessage('状態を取得しました。'),()=>setMessage('状態を取得できません。'))}>状態を再取得</button>
 <div style={{overflowX:'auto',marginTop:20}}><table style={{width:'100%'}}><thead><tr><th>宛先</th><th>有効期限（日本時間）</th><th>状態</th><th>操作</th></tr></thead><tbody>{links.map(l=>{const inactive=Boolean(l.revokedAt||l.consumedAt)||l.expired;return <tr key={l.id}><td>{l.email}</td><td>{new Date(l.expiresAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}</td><td>{l.consumedAt?'契約成立・使用済み':l.revokedAt?'無効':inactive?'期限切れ':'有効'}</td><td>{!inactive&&(confirm===l.id?<><span>この申込URLを無効化しますか？</span><button className="admin-btn" disabled={busy} onClick={()=>void send('revoke',l.id)}>無効化する</button><button className="admin-btn" disabled={busy} onClick={()=>setConfirm(null)}>キャンセル</button></>:<button className="admin-btn" disabled={busy} onClick={()=>setConfirm(l.id)}>無効化</button>)}</td></tr>;})}</tbody></table></div>
 </section>;
}

