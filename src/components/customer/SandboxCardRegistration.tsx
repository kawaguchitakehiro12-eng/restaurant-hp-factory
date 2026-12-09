'use client';

import Link from 'next/link';
import Script from 'next/script';
import {useEffect,useRef,useState} from 'react';

export type CardElement={mount(node:HTMLElement):void;destroy():void};
export type StripeClient={
 elements():{create(type:'card',options:{hidePostalCode:boolean}):CardElement};
 confirmCardSetup(secret:string,data:{payment_method:{card:CardElement}}):Promise<{error?:unknown;setupIntent?:{status:string}}>;
};
export type StripeWindow=Window&{Stripe?:(key:string)=>StripeClient|null};

export function SandboxCardRegistration({token,consentId}:{token:string;consentId:string}){
 const [loaded,setLoaded]=useState(false);
 const [publishableKey,setPublishableKey]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 const [finishing,setFinishing]=useState(false);
 const [completed,setCompleted]=useState(false);
 const frame=useRef<HTMLDivElement>(null);
 const secret=useRef('');
 const card=useRef<CardElement|null>(null);
 const stripe=useRef<StripeClient|null>(null);
 const inFlight=useRef(false);
 const completionId=useRef('');

 useEffect(()=>{
  if(!loaded||!publishableKey||!frame.current)return;
  const client=(window as StripeWindow).Stripe?.(publishableKey);
  if(!client)return;
  const element=client.elements().create('card',{hidePostalCode:true});
  element.mount(frame.current);
  stripe.current=client;
  card.current=element;
  return()=>{element.destroy();stripe.current=null;card.current=null;};
 },[loaded,publishableKey]);

 async function send(action:'start'|'complete'){
  if(action==='complete'&&!completionId.current){completionId.current=crypto.randomUUID();setFinishing(true);}
  const response=await fetch('/api/applications/stripe-sandbox',{method:'POST',credentials:'same-origin',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({token,consentId,action,
    ...(action==='complete'?{requestId:completionId.current}:{})}),signal:AbortSignal.timeout(20000)});
  if(response.status===503&&action==='start'){
   const result=await response.json();
   if(result.state==='maintenance')return result;
   throw Error('CARD_RESULT_UNAVAILABLE');
  }
  if(!response.ok)throw Error('CARD_RESULT_UNAVAILABLE');
  return response.json();
 }

 async function finish(){
  const result=await send('complete');
  if(result.state!=='contract_completed'||result.testOnly!==true||result.contractId!==completionId.current)throw Error('CONTRACT_RESULT_UNAVAILABLE');
  secret.current='';
  setPublishableKey('');
  setReady(false);
  setCompleted(true);
  setStatus('サンドボックスでテスト契約が成立しました。');
 }

 async function run(confirm:boolean){
  if(inFlight.current||completed)return;
  inFlight.current=true;
  setBusy(true);
  try{
   if(confirm){
    if(!stripe.current||!card.current||!secret.current)throw Error('CARD_INPUT_UNAVAILABLE');
    const result=await stripe.current.confirmCardSetup(secret.current,{payment_method:{card:card.current}});
    if(result.error||result.setupIntent?.status!=='succeeded'){
     setStatus('カード認証を確認できません。状態を確認してから再試行してください。');
     return;
    }
    await finish();
    return;
   }
   if(completionId.current){await finish();return;}
   const result=await send('start');
   if(result.state==='maintenance'){
    setStatus('メンテナンス中です。終了後にカード登録を開始してください。');
    return;
   }
   if(result.state==='verification_required'||result.state==='verified'){await finish();return;}
   if(result.state!=='requires_card'||typeof result.publishableKey!=='string'||!/^pk_test_[A-Za-z0-9]+$/.test(result.publishableKey)
    ||typeof result.clientSecret!=='string'||!/^seti_[A-Za-z0-9]+_secret_[A-Za-z0-9]+$/.test(result.clientSecret))throw Error('CARD_RESULT_UNAVAILABLE');
   secret.current=result.clientSecret;
   setPublishableKey(result.publishableKey);
   setReady(true);
   setStatus('Stripeの入力欄でテストカードを入力してください。');
  }catch{
   setStatus('処理結果を確認できません。「登録・成立状況を確認」で照合してください。');
  }finally{
   inFlight.current=false;
   setBusy(false);
  }
 }

 return <section aria-label="テストカード登録">
  {ready&&<Script src="https://js.stripe.com/v3/" onReady={()=>setLoaded(true)}
   onError={()=>setStatus('Stripeの入力欄を読み込めません。')}/>}
  <div ref={frame} aria-label="Stripeカード入力欄" hidden={!ready}/>
  {!completed&&<button className="admin-btn" type="button" disabled={busy} onClick={()=>void run(false)}>
   {ready||finishing?'登録・成立状況を確認':'テストカード登録を開始'}
  </button>}
  {ready&&<button className="admin-btn" type="button" disabled={busy||!loaded||finishing} onClick={()=>void run(true)}>テストカードを認証</button>}
  {status&&<p role="status">{status}</p>}
  {completed&&<Link href="/customer">店舗管理で契約情報・契約確認書を確認する</Link>}
 </section>;
}
