'use client';

import Script from 'next/script';
import {useEffect,useRef,useState} from 'react';
import type {CardElement,StripeClient,StripeWindow} from './SandboxCardRegistration';

export function SandboxCardChange({siteId,onVerified}:{siteId:string;onVerified:()=>void}){
 const endpoint='/api/service-ledger/'+encodeURIComponent(siteId)+'/card/change';
 const storeKey='sakupage-card-change:'+siteId;
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [key,setKey]=useState(''),[loaded,setLoaded]=useState(false);
 const id=useRef(''),secret=useRef(''),flight=useRef(false);
 const slot=useRef<HTMLDivElement>(null),client=useRef<StripeClient|null>(null),card=useRef<CardElement|null>(null);
 useEffect(()=>{
  if(!loaded||!key||!slot.current)return;
  const stripe=(window as StripeWindow).Stripe?.(key);
  if(!stripe)return;
  const element=stripe.elements().create('card',{hidePostalCode:true});
  element.mount(slot.current);client.current=stripe;card.current=element;
  return()=>{element.destroy();card.current=null;client.current=null;};
 },[loaded,key]);
 async function send(action:'start'|'resume'|'verify'){
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action,requestId:id.current}),signal:AbortSignal.timeout(20000)});
  const result=await response.json();
  if(!response.ok)throw Error(result.state==='maintenance'?'MAINTENANCE':result.state==='conflict'?'CONFLICT':'UNCONFIRMED');
  return result;
 }
 async function run(confirm:boolean){
  if(flight.current)return;
  flight.current=true;setBusy(true);
  try{
   const resumeUrl=new URL(window.location.href);
   const resumeId=resumeUrl.searchParams.get('cardChangeRequest');
   id.current ||= sessionStorage.getItem(storeKey)??'';
   if(!id.current&&resumeId&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(resumeId)){
    id.current=resumeId;sessionStorage.setItem(storeKey,resumeId);
    resumeUrl.searchParams.delete('cardChangeRequest');
    window.history.replaceState(window.history.state,'',resumeUrl);
   }
   let result;
   if(confirm){
    if(!id.current||!client.current||!card.current||!secret.current)throw Error();
    const proof=await client.current.confirmCardSetup(secret.current,{payment_method:{card:card.current}});
    if(proof.error||proof.setupIntent?.status!=='succeeded')throw Error();
    result=await send('verify');
   }else if(id.current){result=await send('resume');}
   else{
    id.current=crypto.randomUUID();
    sessionStorage.setItem(storeKey,id.current);
    result=await send('start');
   }
   if(result.state==='verification_required')result=await send('verify');
   if(result.state==='verified'){
    sessionStorage.removeItem(storeKey);id.current='';secret.current='';setKey('');
    setMessage('テストカードの変更を確認しました。');onVerified();return;
   }
   if(result.state!=='requires_card'||!/^pk_test_[A-Za-z0-9]+$/.test(result.publishableKey??'')||
      !/^seti_[A-Za-z0-9]+_secret_[A-Za-z0-9]+$/.test(result.clientSecret??''))throw Error();
   secret.current=result.clientSecret;setKey(result.publishableKey);
   setMessage('Stripeの入力欄にテストカードを入力してください。');
  }catch(error){
   const reason=error instanceof Error?error.message:'';
   if(reason==='MAINTENANCE'||reason==='CONFLICT'){
    if(reason==='MAINTENANCE'){sessionStorage.removeItem(storeKey);id.current='';}
    setMessage(reason==='MAINTENANCE'?'メンテナンス中です。既存カードは保持しています。':'契約または処理中の決済を確認してください。');
   }else setMessage('変更結果を確認できません。同じ変更操作の状態を確認してください。');
  }finally{flight.current=false;setBusy(false);}
 }
 return <section aria-label="テストカード変更">
  {key&&<Script src="https://js.stripe.com/v3/" onReady={()=>setLoaded(true)} onError={()=>setMessage('Stripeを読み込めません。')}/>}
  <div ref={slot} aria-label="Stripeカード入力欄" hidden={!key}/>
  <button type="button" className="admin-btn" disabled={busy} onClick={()=>void run(false)}>テストカード変更・状況確認</button>
  {key&&<button type="button" className="admin-btn" disabled={busy||!loaded} onClick={()=>void run(true)}>テストカードを確認</button>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
