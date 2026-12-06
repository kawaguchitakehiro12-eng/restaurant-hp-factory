'use client';
import Link from 'next/link';
import {useRef,useState} from 'react';

export type TestOfferSummary={id:string;version:string;approved_at:string;revoked_at:string|null};
export function TestApplicationOffers({siteId,offers}:{siteId:string;offers:TestOfferSummary[]}){
 const [reason,setReason]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const lock=useRef(false);
 const active=offers.filter(offer=>!offer.revoked_at);
 async function submit(action:'approve'|'revoke',form?:FormData){
  if(lock.current||uncertain||!reason.trim()||action==='revoke'&&active.length!==1)return;
  const ids={requestId:crypto.randomUUID(),offerId:action==='approve'?crypto.randomUUID():active[0].id};
  const value=(key:string)=>String(form?.get(key)??'');
  const input=action==='approve'?{
   version:value('version'),price:{netYen:2980,taxYen:298,taxBps:1000,grossYen:3278,version:value('priceVersion')},
   terms:{version:value('termsVersion'),text:value('terms')},privacy:{version:value('privacyVersion'),text:value('privacy')},
  }:{};
  lock.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/service-ledger/'+encodeURIComponent(siteId)+'/offers',{
    method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(20000),
    body:JSON.stringify({action,reason,testOnly:true,...ids,...input}),
   });
   if(response.status===403||response.status===401){setMessage('操作には二要素再認証が必要です。');return;}
   if(response.status===400){setMessage('契約条件、規約、プライバシーポリシーの版と全文を確認してください。');return;}
   const receipt=await response.json();
   if(!response.ok||receipt.testOnly!==true||receipt.realContractEnabled!==false||
    receipt.data?.saved!==true||receipt.data.offerId!==ids.offerId)throw Error();
   window.location.reload();
  }catch{setUncertain(true);setMessage('結果を確認できませんでした。再読み込みして履歴を確認してください。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="admin-card">
  <h2>検証用の契約条件</h2>
  <p>登録内容は検証環境の申込全体に適用されます。税込月額3,278円で、確定した規約とプライバシーポリシーの全文を指定してください。</p>
  {offers.length===0?<p>登録済みの検証条件はありません。</p>:<ul>{offers.map(offer=>
   <li key={offer.id}>{offer.version} ／ {offer.revoked_at?'無効':'適用中'} <time dateTime={offer.approved_at}>{new Date(offer.approved_at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}</time></li>)}</ul>}
  <form onSubmit={event=>{event.preventDefault();void submit('approve',new FormData(event.currentTarget));}}>
   <fieldset disabled={busy||uncertain}>
    <label>操作理由 <input maxLength={2000} required value={reason} onChange={event=>setReason(event.target.value)}/></label>
    {active.length===0&&<>
     <label>契約条件の版 <input name="version" required maxLength={100}/></label>
     <label>料金の版 <input name="priceVersion" required maxLength={100}/></label>
     <label>規約の版 <input name="termsVersion" required maxLength={100}/></label>
     <label>規約の全文 <textarea name="terms" required rows={6}/></label>
     <label>プライバシーポリシーの版 <input name="privacyVersion" required maxLength={100}/></label>
     <label>プライバシーポリシーの全文 <textarea name="privacy" required rows={6}/></label>
     <button type="submit">検証用の契約条件を登録</button>
    </>}
    {active.length===1&&<button type="button" disabled={!reason.trim()} onClick={()=>{if(window.confirm('現在の検証用契約条件を無効にしますか？'))void submit('revoke');}}>現在の条件を無効にする</button>}
   </fieldset>
  </form>
  {message&&<p role="status">{message} <Link href="/admin/security" target="_blank" rel="noopener noreferrer">セキュリティ設定</Link></p>}
 </section>;
}
