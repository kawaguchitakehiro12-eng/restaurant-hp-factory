'use client';

import {useRef,useState} from 'react';
import Link from 'next/link';

const outcomeLabels:Record<string,string>={
 submitted:'Stripe Sandboxに送信済みです。受信記録を取り込んで照合してください。',
 saved:'結果を台帳に反映しました。',
 replayed:'処理済みの予約です。',
 blocked:'対象店舗・予約の状態を確認してください。',
 review:'台帳の照合が必要です。',
};

type RefundReservationInput={invoiceId:string;paymentEventId:string;amountYen:number;reason:string;revision:number};

function SandboxRefundReservation({onReserved}:{onReserved:(id:string)=>void}){
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const flight=useRef(false);
 const pending=useRef<{requestId:string;input:RefundReservationInput}|null>(null);
 async function reserve(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(flight.current)return;
  const fields=new FormData(event.currentTarget);
  const input={invoiceId:String(fields.get('invoiceId')??'').trim(),paymentEventId:String(fields.get('paymentEventId')??'').trim(),
   amountYen:Number(fields.get('amountYen')),reason:String(fields.get('reason')??'').trim(),revision:Number(fields.get('revision'))};
  if(pending.current&&JSON.stringify(pending.current.input)!==JSON.stringify(input)){
   setMessage('前回の処理結果が不明です。台帳を照合するか、前回と同じ入力で再確認してください。');return;
  }
  pending.current??={requestId:crypto.randomUUID(),input};
  const {requestId}=pending.current;
  flight.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/service-ledger/synthetic-stripe-notice-qa-20261207/adjustments',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'refund_request',requestId,...input}),
   });
   const result=await response.json();
   if(response.ok&&result.data?.requestId===requestId&&result.data.state==='requested'){
    pending.current=null;onReserved(requestId);setMessage('Sandbox返金を予約しました。');return;
   }
   if([400,401,403,409].includes(response.status)){
    if(response.status===400||response.status===409)pending.current=null;
    setMessage(result.error??'再認証と請求状態を確認してください。');return;
   }
   setMessage('返金予約の結果が不明です。同じ入力で再確認してください。');
  }catch{setMessage('返金予約の結果が不明です。同じ入力で再確認してください。');}
  finally{flight.current=false;setBusy(false);}
 }
 return <form onSubmit={reserve}>
  <h3>架空バル QAのSandbox返金予約</h3>
  <label className="admin-form-label">請求ID<input name="invoiceId" required className="admin-form-input"/></label>
  <label className="admin-form-label">入金イベントの台帳ID<input name="paymentEventId" required className="admin-form-input"/></label>
  <label className="admin-form-label">請求の版<input name="revision" type="number" min="1" step="1" required className="admin-form-input"/></label>
  <label className="admin-form-label">返金額（円）<input name="amountYen" type="number" min="1" step="1" required className="admin-form-input"/></label>
  <label className="admin-form-label">理由<input name="reason" maxLength={2000} required className="admin-form-input"/></label>
  <button className="admin-btn" disabled={busy}>Sandbox返金を予約</button>
  {message&&<p role="status">{message}</p>}
 </form>;
}

export function Stage4StripeControls(){
 const [eventId,setEventId]=useState('');
 const [reservationId,setReservationId]=useState('');
 const [busy,setBusy]=useState(false);
 const [result,setResult]=useState('');
 const flight=useRef(false);
 async function run(action:'reconcile'|'scheduled'|'payment'|'refund'){
  if(flight.current)return;
  if(action!=='reconcile'&&!window.confirm('架空店舗のStripe Sandbox処理を実行しますか？'))return;
  flight.current=true;
  setBusy(true);
  setResult('');
  try{
   const input=action==='reconcile'?{eventId:eventId.trim(),...(reservationId.trim()?{recoveryReservationId:reservationId.trim()}:{})}:
    action==='scheduled'?{operation:action}:{operation:action,id:reservationId.trim()};
   const response=await fetch('/api/admin/stripe-sandbox/'+(action==='reconcile'?'reconcile':'dispatch'),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
   });
   if(response.status===401||response.status===403){
    setResult('オーナーの二要素再認証を確認してください。');
    return;
   }
   const data=await response.json();
   if(response.ok&&action==='scheduled'&&data.testOnly===true){
    const counts=data.data;
    if([counts?.submitted,counts?.blocked,counts?.review].every(n=>Number.isSafeInteger(n)&&n>=0)){
     setResult(`送信 ${counts.submitted}件、対象外 ${counts.blocked}件、要確認 ${counts.review}件。`);
     return;
    }
   }
   setResult(outcomeLabels[data.outcome]??'結果を確認できません。再実行する前に台帳を確認してください。');
  }catch{
   setResult('結果を確認できません。再実行する前に台帳を確認してください。');
  }finally{
   flight.current=false;
   setBusy(false);
  }
 }
 return <section className="admin-card">
  <h2>架空店舗のSandbox決済検証</h2>
  <p><Link href="/admin/security">二要素再認証</Link>後に操作できます。</p>
  <button type="button" className="admin-btn" disabled={busy} onClick={()=>void run('scheduled')}>期日のある決済を確認して実行</button>
  <label className="admin-form-label">決済・返金の予約ID<input className="admin-form-input" value={reservationId} onChange={e=>setReservationId(e.target.value)}/></label>
  <button type="button" className="admin-btn" disabled={busy||!reservationId.trim()} onClick={()=>void run('payment')}>予約済み決済を実行</button>{' '}
  <button type="button" className="admin-btn" disabled={busy||!reservationId.trim()} onClick={()=>void run('refund')}>予約済み返金を実行</button>
  <label className="admin-form-label">取り込み済みのStripeイベントID<input className="admin-form-input" value={eventId} onChange={e=>setEventId(e.target.value)}/></label>
  <button type="button" className="admin-btn" disabled={busy||!eventId.trim()} onClick={()=>void run('reconcile')}>決済結果を照合</button>
  {result&&<p role="status">{result}</p>}
  <SandboxRefundReservation onReserved={setReservationId}/>
 </section>;
}
