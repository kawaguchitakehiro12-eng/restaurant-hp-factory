'use client';
import Script from 'next/script';
import {useRef,useState} from 'react';
import type {PortalInvoice} from '@/lib/service-ledger/portal-snapshot';

type BrowserStripe={handleCardAction(clientSecret:string):Promise<{error?:unknown;paymentIntent?:{status:string}}>};
type PaymentResponse={outcome:string;attemptId?:string;clientSecret?:string;publishableKey?:string};

export function SandboxArrearsPayment({siteId,invoice,refresh}:{siteId:string;invoice:PortalInvoice;refresh:()=>Promise<void>}){
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [attempt,setAttempt]=useState<string|null>(null);
 const lock=useRef(false);
 const url='/api/service-ledger/'+encodeURIComponent(siteId)+'/stripe-payment';
 async function send(data:Record<string,unknown>):Promise<PaymentResponse>{
  const response=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({invoiceId:invoice.id,...data}),signal:AbortSignal.timeout(35000)});
  return response.json();
 }
 async function pay(){
  if(lock.current||!invoice.revision)return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   const resume=Boolean(attempt||invoice.paymentPending);
   const attemptId=resume?attempt:crypto.randomUUID();
   if(!resume)setAttempt(attemptId);
   let result=await send(resume?{action:'resume',...(attemptId?{attemptId}:{})}:
    {action:'start',attemptId,revision:invoice.revision});
   if(!resume&&result.outcome==='maintenance'){
    setAttempt(null);
    setMessage('メンテナンス中です。終了後にお支払いを開始してください。');
    return;
   }
   if(result.outcome==='requires_action'&&result.clientSecret&&result.publishableKey&&result.attemptId){
    setAttempt(result.attemptId);
    const stripe=(window as Window&{Stripe?:(key:string)=>BrowserStripe|null}).Stripe?.(result.publishableKey);
    if(!stripe)throw Error();
    const action=await stripe.handleCardAction(result.clientSecret);
    if(action.error){setMessage('本人認証を完了できませんでした。支払い結果を確認してください。認証を続けられる場合は、同じ支払いを再開します。');return;}
    result=await send({action:'resume',attemptId:result.attemptId});
   }
   await refresh().catch(()=>{});
   if(result.outcome==='succeeded'){setMessage('台帳への入金反映を確認しました。');return;}
   if(result.outcome==='failed'||result.outcome==='blocked'||result.outcome==='none'||result.outcome==='conflict'){
    setAttempt(null);
    setMessage('支払い状況または登録カードを確認してください。');
    return;
   }
   if(result.outcome==='awaiting_failure_reconciliation'){
    setMessage('決済を完了できませんでした。重複を防ぐため、結果の反映後にお支払いをやり直せます。');
    return;
   }
   setMessage(result.outcome==='disabled'?'支払い機能は準備中です。':'支払い結果を確認中です。時間をおいて結果を確認してください。');
  }catch{setMessage('支払い結果を取得できません。結果を確認してください。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section><Script src="https://js.stripe.com/v3/" strategy="afterInteractive" onReady={()=>setReady(true)}/>
  <button className="admin-btn" disabled={!ready||busy||!invoice.revision} onClick={()=>void pay()}>
   {invoice.period.slice(0,7)}分 {attempt||invoice.paymentPending?'支払い結果を確認':`¥${invoice.balanceYen.toLocaleString('ja-JP')}を支払う`}
  </button>{message&&<p role="status">{message}</p>}</section>;
}
