'use client';
import {useEffect,useState} from 'react';
import {SandboxCardChange} from './SandboxCardChange';
type MaskedCard={brand:string;last4:string;expiryMonth:number;expiryYear:number};
export function LedgerCard({siteId,canChange,sandboxChange=false}:{siteId:string;canChange:boolean;sandboxChange?:boolean}){
 const [state,setState]=useState<{siteId:string;card:MaskedCard|null;error:boolean}|null>(null);
 const [readVersion,setReadVersion]=useState(0);
 useEffect(()=>{let active=true;const controller=new AbortController();
  void fetch('/api/service-ledger/'+encodeURIComponent(siteId)+'/card',{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(async response=>{
   if(!response.ok)throw Error();const {data}=await response.json();
   if(data!==null&&(!data||typeof data.brand!=='string'||data.brand.length>40||!/^\d{4}$/.test(data.last4)||!Number.isInteger(data.expiryMonth)||data.expiryMonth<1||data.expiryMonth>12||!Number.isInteger(data.expiryYear)))throw Error();
   if(active)setState({siteId,card:data===null?null:{brand:data.brand,last4:data.last4,expiryMonth:data.expiryMonth,expiryYear:data.expiryYear},error:false});
  }).catch(()=>{if(active)setState({siteId,card:null,error:true});});return()=>{active=false;controller.abort();};
 },[siteId,readVersion]);
 const current=state?.siteId===siteId?state:null;
 return <section className="admin-card"><h2>登録済みカード</h2>{!current?<p role="status">カードの確認記録を読み込み中…</p>:current.error?<p role="alert">カード情報を取得できません。未登録と判断せず、時間をおいて再読み込みしてください。</p>:current.card?<p>{current.card.brand} •••• {current.card.last4} / 有効期限 {String(current.card.expiryMonth).padStart(2,'0')}/{current.card.expiryYear}</p>:<p>このHPに紐付いた確認済みカードの記録はありません。</p>}<p>Preview検証用です。実カード番号を入力しないでください。</p>{canChange&&(sandboxChange?
  <SandboxCardChange key={siteId} siteId={siteId} onVerified={()=>setReadVersion(v=>v+1)}/>:
  <button className="admin-btn" disabled>カード登録・変更（接続準備中）</button>)}</section>;
}
