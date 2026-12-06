'use client';
import {useRouter} from 'next/navigation';
import {useRef,useState} from 'react';

const labels={available:'取得候補',unavailable:'取得不可',review:'要確認'} as const;
type Quote={domain:string;status:keyof typeof labels};
export function LedgerRegistrarCheck({site}:{site:string}){
 const router=useRouter(),lock=useRef(false);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[quotes,setQuotes]=useState<Quote[]>([]);
 async function check(){
  if(lock.current)return;
  lock.current=true;setBusy(true);setStatus('');setQuotes([]);
  try{
   const response=await fetch('/api/service-ledger/'+encodeURIComponent(site)+'/domain/check',{
    method:'POST',signal:AbortSignal.timeout(16000),
   });
   const result=await response.json();
   if(!response.ok||result.purchaseAuthorized!==false||!Array.isArray(result.quotes))throw Error('CHECK_UNKNOWN');
   setQuotes(result.quotes as Quote[]);router.refresh();
   setStatus('取得可否を確認しました。');
  }catch{setStatus('取得可否を確認できません。設定とオーナー再認証を確認してください。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section>
  <button className="admin-btn" disabled={busy} onClick={()=>void check()}>希望ドメインの取得可否を確認</button>
  <p role="status">{status}</p>
  {quotes.length>0&&<ol>{quotes.map(quote=><li key={quote.domain}>{quote.domain} {labels[quote.status]}</li>)}</ol>}
 </section>;
}
