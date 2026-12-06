'use client';

import {useRef,useState,type FormEvent} from 'react';

export function ReviewRunForm({runId}:{runId:string}){
 const pending=useRef<{requestId:string;reason:string}|null>(null);
 const inFlight=useRef(false);
 const [status,setStatus]=useState<'idle'|'saving'|'unknown'|'saved'|'rejected'>('idle');
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(inFlight.current||status==='saved'||status==='rejected')return;
  if(!pending.current){
   const form=new FormData(event.currentTarget);
   const reason=String(form.get('reason')??'').trim();
   if(!reason||form.get('checked')!=='on')return;
   pending.current={requestId:crypto.randomUUID(),reason};
  }
  const {requestId,reason}=pending.current;
  inFlight.current=true;
  setStatus('saving');
  try{
   const response=await fetch('/api/admin/service-jobs/review',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({runId,requestId,reason,checked:true}),signal:AbortSignal.timeout(15000)});
   const data=await response.json();
   if(response.ok&&data.outcome==='saved'&&data.runId===runId&&data.requestId===requestId)setStatus('saved');
   else if([400,401,403,409].includes(response.status))setStatus('rejected');
   else setStatus('unknown');
  }catch{setStatus('unknown');}
  finally{inFlight.current=false;}
 }
 return <form method="post" onSubmit={submit}>
  <fieldset disabled={status!=='idle'}>
   <legend>照合結果の記録</legend>
   <label>照合結果と再開を認める理由 <textarea name="reason" required maxLength={1000}/></label>
   <label><input name="checked" type="checkbox" required/> 対象の契約・請求・送信待ちを台帳と照合しました</label>
  </fieldset>
  <button type="submit" disabled={status!=='idle'&&status!=='unknown'}>
   {status==='unknown'?'同じ記録の保存結果を確認':'照合結果を監査記録に保存'}
  </button>
  {status==='saved'&&<p role="status">照合結果を保存しました。元の実行記録は結果不明のまま保持されます。</p>}
  {status==='rejected'&&<p role="alert">再認証と実行状態を確認し、画面を再読み込みしてください。</p>}
  {status==='unknown'&&<p role="alert">保存結果が不明です。同じ記録の保存結果を再確認できます。</p>}
 </form>;
}
