'use client';
import {useEffect,useState} from 'react';

export function DocumentArchiveStatus(){
 const [status,setStatus]=useState<{retry:number;review:number}|null>(null);
 const [unavailable,setUnavailable]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch('/api/admin/document-archive-status',{cache:'no-store',signal:controller.signal})
   .then(async response=>{
    if(!response.ok)throw Error();
    const body=await response.json();
    if(!controller.signal.aborted)setStatus(body.data);
   }).catch(()=>{if(!controller.signal.aborted)setUnavailable(true);});
  return()=>controller.abort();
 },[]);
 return <section className="admin-card"><h2>証憑原本の保存状況</h2>
  {status&&<p role={status.review?'alert':'status'}>自動再処理待ち {status.retry}件・運営確認が必要 {status.review}件</p>}
  {unavailable&&<p role="status">保存状況を取得できません。オーナー認証を確認してください。</p>}
 </section>;
}
