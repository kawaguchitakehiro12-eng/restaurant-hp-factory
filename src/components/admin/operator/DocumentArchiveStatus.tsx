'use client';
import {useEffect,useState} from 'react';

export function DocumentArchiveStatus({scopedRun=false}:{scopedRun?:boolean}){
 const [status,setStatus]=useState<{retry:number;review:number}|null>(null);
 const [unavailable,setUnavailable]=useState(false);
 const [busy,setBusy]=useState(false);
 const [result,setResult]=useState('');
 async function runScopedArchive(){
  setBusy(true);
  setResult('');
  try{
   const response=await fetch('/api/admin/document-archive-status',{
    method:'POST',headers:{'Content-Type':'application/json'},body:'{}',
   });
   if(response.status===401||response.status===403){
    setResult('オーナーでログインし、二要素再認証を行ってください。');
    return;
   }
   if(!response.ok)throw Error();
   const body=await response.json();
   const {saved,retry,review}=body.data;
   if(![saved,retry,review].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error();
   setResult(`保存 ${saved}件、再処理待ち ${retry}件、運営確認 ${review}件。`);
  }catch{
   setResult('保存結果を確認できません。再実行前に台帳を確認してください。');
  }finally{setBusy(false);}
 }
 useEffect(()=>{
  if(scopedRun)return;
  const controller=new AbortController();
  void fetch('/api/admin/document-archive-status',{cache:'no-store',signal:controller.signal})
   .then(async response=>{
    if(!response.ok)throw Error();
    const body=await response.json();
    if(!controller.signal.aborted)setStatus(body.data);
   }).catch(()=>{if(!controller.signal.aborted)setUnavailable(true);});
  return()=>controller.abort();
 },[scopedRun]);
 return <section className="admin-card"><h2>証憑原本の保存状況</h2>
  {scopedRun&&<p><a href="/admin/security">二要素再認証</a>{' '}
   <button type="button" className="admin-btn admin-btn--secondary" disabled={busy} onClick={()=>void runScopedArchive()}>
    {busy?'処理中…':'架空店舗の発行済み原本を保存'}
   </button></p>}
  {result&&<p role="status">{result}</p>}
  {status&&<p role={status.review?'alert':'status'}>自動再処理待ち {status.retry}件・運営確認が必要 {status.review}件</p>}
  {unavailable&&<p role="status">保存状況を取得できません。オーナー認証を確認してください。</p>}
 </section>;
}
