'use client';
import {useRef,useState} from 'react';

export function CustomerEmailChange(){
 const [email,setEmail]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const password=useRef<HTMLInputElement>(null);
 const lock=useRef(false),last=useRef<{email:string;id:string}|null>(null);
 async function submit(action:'prepare'|'complete'){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  const next=email.trim().toLowerCase();
  if(action==='prepare'&&last.current?.email!==next)last.current={email:next,id:crypto.randomUUID()};
  try{
   const response=await fetch('/api/customer/account/email',{
    method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),
    body:JSON.stringify(action==='prepare'?{action,nextEmail:next,requestId:last.current?.id,password:password.current?.value}:{action}),
   });
   const data=await response.json();
   if(data.state==='disabled'){setMessage('この環境では変更を受け付けていません。');return;}
   if(data.state==='reauthentication_required'){setMessage('現在のパスワードを確認してください。');return;}
   if(response.status===409){setMessage('変更処理の記録を確認してください。新しい申請は行われていません。');return;}
   if(!response.ok)throw Error();
   if(data.state==='complete'){setMessage('ログイン用メールアドレスと連絡先メールを更新しました。');return;}
   if(data.state==='none'){setMessage('確認待ちの変更はありません。');return;}
   if(data.state==='pending'){setMessage('変更申請は確認待ちです。現在と変更先のメールアドレスで確認を済ませ、下のボタンで結果を確認してください。');return;}
   throw Error();
  }catch{setMessage('結果を確認できません。確認メールの再申請前に、変更結果を確認してください。');}
  finally{if(password.current)password.current.value='';lock.current=false;setBusy(false);}
 }
 return <section className="admin-card"><h1>ログイン用メールアドレス変更</h1>
  <form onSubmit={event=>{event.preventDefault();void submit('prepare');}}>
   <label>変更先メールアドレス <input value={email} type="email" required maxLength={254} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label>
   <label>現在のパスワード <input ref={password} type="password" autoComplete="current-password" required maxLength={256} disabled={busy}/></label>
   <button type="submit" disabled={busy}>変更を申請</button>
  </form>
  <button type="button" disabled={busy} onClick={()=>void submit('complete')}>確認後に変更結果を反映</button>
  {message&&<p role="status">{message}</p>}
 </section>;
}
