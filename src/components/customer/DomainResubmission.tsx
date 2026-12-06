'use client';
import {useRouter} from 'next/navigation';
import {useRef,useState} from 'react';

type Command={requestId:string;revision:number;candidates:string[]};
export function DomainResubmission({site,revision}:{site:string;revision:number}){
 const router=useRouter(),lock=useRef(false);
 const [busy,setBusy]=useState(false),[pending,setPending]=useState<Command|null>(null),[status,setStatus]=useState('');
 async function save(form:HTMLFormElement){
  if(lock.current)return;
  lock.current=true;setBusy(true);setStatus('');
  const candidates=new FormData(form).getAll('candidate').map(value=>String(value).trim()).filter(Boolean);
  const command=pending??{requestId:crypto.randomUUID(),revision,candidates};
  try{
   const response=await fetch('/api/service-ledger/'+encodeURIComponent(site)+'/domain/resubmit',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(15000),
   });
   const result=await response.json();
   if(response.status>=500||response.ok&&(result.saved!==true||result.requestId!==command.requestId))throw Error('RESULT_UNKNOWN');
   if(!response.ok){setPending(null);setStatus(result.error??'入力内容を確認してください。');return;}
   setPending(null);form.reset();setStatus('希望ドメインを受け付けました。');router.refresh();
  }catch{setPending(command);setStatus('受付結果を確認できません。同じ内容で再確認できます。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <form onSubmit={event=>{event.preventDefault();void save(event.currentTarget);}}>
  <p>取得できなかった候補に代わる .com ドメインを、希望順に3〜5件入力してください。</p>
  <fieldset disabled={busy||Boolean(pending)}>{[1,2,3,4,5].map(number=><label key={number}>
   第{number}希望 <input name="candidate" required={number<=3} maxLength={253} autoCapitalize="none" spellCheck={false}/>
  </label>)}</fieldset>
  <button className="admin-btn" disabled={busy}>{pending?'受付結果を再確認':'希望ドメインを再提出'}</button>
  <p role="status">{status}</p>
 </form>;
}
