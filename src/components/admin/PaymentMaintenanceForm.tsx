'use client';

import Link from 'next/link';
import {useRef,useState,type FormEvent} from 'react';

const messages:Record<string,string>={
 saved:'設定を保存しました。再読み込みすると最新の状態を確認できます。',
 conflict:'設定が更新されています。最新の状態を確認してください。',
 notice:'通常のメンテナンスは開始の7日以上前に設定してください。',
 invalid:'日時と変更理由を確認してください。',
 reauth:'オーナーの二要素再認証後に保存してください。',
 unknown:'保存結果を確認できません。繰り返し押さず、再読み込みして結果を確認してください。',
};

export function PaymentMaintenanceForm({revision,start,end}:{revision:number;start:string;end:string}){
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [locked,setLocked]=useState(false);
 const inFlight=useRef(false);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(inFlight.current||locked)return;
  const data=new FormData(event.currentTarget);
  const clear=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='clear';
  const body={revision,start:clear?null:data.get('start'),end:clear?null:data.get('end'),
   reason:data.get('reason'),emergency:!clear&&data.has('emergency')};
  inFlight.current=true;
  setBusy(true);
  try{
   const response=await fetch('/api/admin/payment-maintenance',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
   });
   const result=await response.json();
   const state=Object.hasOwn(messages,result.state)?result.state:'unknown';
   setStatus(state);
   setLocked(['saved','conflict','unknown'].includes(state));
  }catch{
   setStatus('unknown');
   setLocked(true);
  }finally{
   inFlight.current=false;
   setBusy(false);
  }
 }
 return <form onSubmit={submit}>
  <fieldset disabled={busy||locked}>
   <legend>メンテナンスの変更</legend>
   <label>開始（日本時間） <input type="datetime-local" name="start" defaultValue={start} required/></label>
   <label>終了（日本時間） <input type="datetime-local" name="end" defaultValue={end} required/></label>
   <label>変更理由 <input name="reason" maxLength={500} required/></label>
   <label><input type="checkbox" name="emergency"/> 緊急メンテナンス</label>
   <button type="submit">設定を保存</button>
   <button type="submit" formNoValidate value="clear">設定を解除</button>
  </fieldset>
  {status&&<p role="status">{messages[status]} {status==='reauth'&&<Link href="/admin/security">二要素再認証へ</Link>}</p>}
 </form>;
}
