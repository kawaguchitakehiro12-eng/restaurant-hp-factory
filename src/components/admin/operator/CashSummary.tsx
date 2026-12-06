'use client';
import {useState} from 'react';
type Totals={receivedYen:string;refundedYen:string;netReceivedYen:string};
const yen=(value:string)=>BigInt(value).toLocaleString('ja-JP')+'円';

export function CashSummary(){
 const [from,setFrom]=useState(''),[to,setTo]=useState('');
 const [result,setResult]=useState<{data:Totals;label:string}|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function load(all:boolean){
  if(busy)return;
  if(!all&&(!from||!to||from>to)){setMessage('正しい集計期間を指定してください。');return;}
  setBusy(true);setMessage('');
  const query=all?'':'?'+new URLSearchParams({from,to});
  try{
   const response=await fetch('/api/admin/cash-summary'+query,{cache:'no-store',signal:AbortSignal.timeout(15000)});
   const body=await response.json();
   if(!response.ok){setMessage(body.error??'入金集計を取得できません。');return;}
   setResult({data:body.data,label:all?'全期間':from+'〜'+to});
  }catch{setMessage('入金集計を取得できません。');}
  finally{setBusy(false);}
 }
 return <section className="admin-card"><h2>台帳の入金集計</h2><p>入金・返金の台帳反映日で集計します（日本時間）。</p>
  <button className="admin-btn" disabled={busy} onClick={()=>void load(true)}>全期間を集計</button>
  <form onSubmit={event=>{event.preventDefault();void load(false);}}>
   <label>開始日 <input type="date" required disabled={busy} value={from} onChange={event=>setFrom(event.target.value)}/></label>
   <label>終了日 <input type="date" required disabled={busy} value={to} onChange={event=>setTo(event.target.value)}/></label>
   <button className="admin-btn" disabled={busy}>指定期間を集計</button>
  </form>
  {message&&<p role="status">{message}</p>}
  {result&&<><h3>{result.label}</h3><dl><div><dt>入金</dt><dd>{yen(result.data.receivedYen)}</dd></div>
   <div><dt>返金</dt><dd>{yen(result.data.refundedYen)}</dd></div>
   <div><dt>返金差引後の入金</dt><dd>{yen(result.data.netReceivedYen)}</dd></div></dl></>}
 </section>;
}
