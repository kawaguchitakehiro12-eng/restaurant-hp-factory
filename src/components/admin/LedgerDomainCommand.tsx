'use client';

import Link from 'next/link';
import {useRef,useState,type FormEvent} from 'react';

type Action='request'|'approve'|'stop_renewal';
const labels:Record<Action,string>={
 request:'ドメイン申請を台帳に記録',
 approve:'見積もりを内部承認',
 stop_renewal:'更新停止を台帳に記録',
};

export function LedgerDomainCommand({siteId,revision,state}:{siteId:string;revision:number;state:'requested'|'approved'|'renewal_stopped'|null}){
 const [action,setAction]=useState<Action>(state===null?'request':state==='requested'?'approve':'stop_renewal');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [requiresReadback,setRequiresReadback]=useState(false);
 const inFlight=useRef(false);

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(inFlight.current||requiresReadback)return;
  const fields=new FormData(event.currentTarget);
  const reason=String(fields.get('reason')??'').trim();
  if(!reason){setMessage('理由を入力してください。');return;}
  let data:Record<string,string|number>={reason};
  if(action==='request')data={reason,contractId:String(fields.get('contractId')??'').trim()};
  if(action==='approve'){
   const quoteAt=String(fields.get('quoteAt')??'');
   if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(quoteAt)){
    setMessage('見積もり確認日時を日本時間で入力してください。');
    return;
   }
   data={
    reason,
    domain:String(fields.get('domain')??'').trim().toLowerCase(),
    registrationEstimateYen:Number(fields.get('registrationEstimateYen')),
    renewalEstimateYen:Number(fields.get('renewalEstimateYen')),
    quoteAt:quoteAt+':00+09:00',
   };
  }
  const requestId=crypto.randomUUID();
  inFlight.current=true;
  setBusy(true);
  setMessage('');
  try{
   const response=await fetch('/api/service-ledger/'+encodeURIComponent(siteId)+'/domain',{
    method:'POST',
    credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,revision,requestId,data}),
    signal:AbortSignal.timeout(15000),
   });
   const body=await response.json();
   if(response.status===400||response.status===401||response.status===403){
    setMessage(response.status===400?'理由、見積もり、契約IDまたは候補ドメインを確認してください。':'オーナー権限と直近5分以内の二要素再認証を確認してください。');
    return;
   }
   if(response.status===409){
    setRequiresReadback(true);
    setMessage('台帳の状態が変わりました。再読み込みして最新の状態を確認してください。');
    return;
   }
   const result=body.data;
   if(!response.ok||result?.saved!==true||result.requestId!==requestId||result.siteId!==siteId
    ||result.revision!==revision+1||result.purchaseAuthorized!==false)throw Error();
   setRequiresReadback(true);
   setMessage('台帳への記録を確認しました。再読み込みで最新の状態を表示できます。');
  }catch{
   setRequiresReadback(true);
   setMessage('記録結果が不明です。入力を控え、再読み込みして台帳を確認してください。');
  }finally{
   inFlight.current=false;
   setBusy(false);
  }
 }

 return <form method="post" onSubmit={submit}>
  <fieldset disabled={busy||requiresReadback} style={{display:'grid',gap:12}}>
   <legend>オーナーの台帳操作</legend>
   <p><Link href="/admin/security">二要素再認証</Link>が必要です。</p>
   {state==='requested'&&<label>操作 <select className="admin-form-select" value={action}
    onChange={event=>setAction(event.target.value==='approve'?'approve':'stop_renewal')}>
    <option value="approve">{labels.approve}</option>
    <option value="stop_renewal">{labels.stop_renewal}</option>
   </select></label>}
   {action==='request'&&<label>契約ID <input className="admin-form-input" name="contractId" required maxLength={36} pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"/></label>}
   {action==='approve'&&<>
    <label>現在の候補ドメイン <input className="admin-form-input" name="domain" required maxLength={67}/></label>
    <label>取得費用の見積もり（円） <input className="admin-form-input" name="registrationEstimateYen" type="number" min={0} max={2500} step={1} required/></label>
    <label>年間更新費用の見積もり（円） <input className="admin-form-input" name="renewalEstimateYen" type="number" min={0} max={2500} step={1} required/></label>
    <label>見積もり確認日時（日本時間・24時間以内） <input className="admin-form-input" name="quoteAt" type="datetime-local" required/></label>
   </>}
   <label>理由 <textarea className="admin-form-input" name="reason" required maxLength={1000}/></label>
   <button className="admin-btn" type="submit">{busy?'記録を確認中…':labels[action]}</button>
  </fieldset>
  {message&&<p role="status">{message}</p>}
  {requiresReadback&&<button className="admin-btn" type="button" onClick={()=>window.location.reload()}>台帳を再読み込み</button>}
 </form>;
}
