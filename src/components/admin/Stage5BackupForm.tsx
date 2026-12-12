'use client';

import Link from 'next/link';
import {useRef,useState,type FormEvent} from 'react';

export function Stage5BackupForm(){
 const inFlight=useRef(false);
 const [busy,setBusy]=useState(false);
 const [locked,setLocked]=useState(false);
 const [message,setMessage]=useState('');
 const [reauth,setReauth]=useState(false);

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(inFlight.current||locked)return;
  const generation=String(new FormData(event.currentTarget).get('generation')??'').trim();
  if(!/^qa-[a-z0-9-]{1,64}$/.test(generation)){
   setReauth(false);
   setMessage('世代名は qa- で始め、半角の小文字・数字・ハイフンで入力してください。');
   return;
  }
  inFlight.current=true;
  setBusy(true);
  setReauth(false);
  try{
   const response=await fetch('/api/admin/service-backup',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({generation}),
   });
   if(response.status===401||response.status===403){
    setReauth(true);
    setMessage('オーナーの二要素再認証後に実行してください。');
    return;
   }
   const result=await response.json();
   if(response.ok&&result.state==='verified'&&result.generation===generation&&
    Number.isSafeInteger(result.verifiedCount)&&/^[a-f0-9]{64}$/.test(result.manifestSha256)){
    setLocked(true);
    setMessage(`保存・照合済み。照合対象 ${result.verifiedCount} 件。マニフェスト SHA-256 ${result.manifestSha256}`);
    return;
   }
   if(response.status===400){
    setMessage('世代名を確認してください。');
    return;
   }
   throw Error('BACKUP_RESULT_UNCONFIRMED');
  }catch{
   setLocked(true);
   try{
    const status=await fetch('/api/admin/service-backup?generation='+encodeURIComponent(generation),{cache:'no-store'});
    const receipt=await status.json();
    if(status.ok&&receipt.state==='verified'&&receipt.generation===generation&&
     /^[a-f0-9]{64}$/.test(receipt.manifestSha256)){
     setMessage('完了台帳で保存・照合済みを確認しました。マニフェスト SHA-256 '+receipt.manifestSha256);
     return;
    }
   }catch{
    // The write outcome remains unknown when the read cannot be confirmed.
   }
   setMessage('保存結果を確認できません。別の世代で再実行せず、運営記録を確認してください。');
  }finally{
   inFlight.current=false;
   setBusy(false);
  }
 }

 return <section>
  <h2>検証用サービスバックアップ</h2>
  <p>架空店舗のデータを非公開のQAバケットに暗号化して保存します。</p>
  <form onSubmit={submit}>
   <fieldset disabled={busy||locked}>
    <label>バックアップ世代名 <input name="generation" placeholder="qa-stage5-example"
     autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={67} required/></label>
    <button type="submit">{busy?'保存・照合中':'バックアップを保存して照合'}</button>
   </fieldset>
  </form>
  {message&&<p role="status" style={{overflowWrap:'anywhere'}}>{message}
   {reauth&&<> <Link href="/admin/security" target="_blank" rel="noopener">二要素再認証へ（別タブ）</Link></>}
  </p>}
 </section>;
}
