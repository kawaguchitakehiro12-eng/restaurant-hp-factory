'use client';
import {useRef,useState} from 'react';

export function StripeInboxImportControl({paged=false}:{paged?:boolean}){
 const flight=useRef(false);
 const [busy,setBusy]=useState(false);
 const [result,setResult]=useState('');
 const [cursor,setCursor]=useState(0);
 async function run(){
  if(flight.current)return;
  flight.current=true;setBusy(true);setResult('');
  try{
   const response=await fetch('/api/admin/stripe-sandbox/import-inbox',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({after:paged?cursor:0}),
    signal:AbortSignal.timeout(20000),
   });
   if(!response.ok){setResult('取込を確認できません。HTTP '+response.status+'。再認証と結果を確認してください。');return;}
   const data=await response.json();
   if(data.testOnly!==true||!Number.isInteger(data.imported))throw Error();
   if(paged){
    if(!Number.isSafeInteger(data.cursor)||data.cursor<cursor)throw Error();
    setCursor(data.cursor);
   }
   setResult('HTTP 200。受信台帳を照合した件数 '+data.imported+' 件。');
  }catch{setResult('取込結果が不明です。再実行前に運営記録を確認してください。');}
  finally{flight.current=false;setBusy(false);}
 }
 return <section className="admin-card">
  <h2>Stripe Sandbox受信記録</h2>
  <p>二要素再認証後に実行できます。決済・返金は行いません。</p>
  <button type="button" className="admin-btn" disabled={busy} onClick={()=>void run()}>受信記録を取り込む</button>
  {paged&&cursor>0&&<p>照合済み位置 {cursor}</p>}
  {result&&<p role="status">{result}</p>}
 </section>;
}
