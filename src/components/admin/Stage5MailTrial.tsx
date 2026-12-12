'use client';

import {useRef,useState} from 'react';

export function Stage5MailTrial({warning=false}:{warning?:boolean}={}){
 const requestId=useRef<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [finished,setFinished]=useState(false);

 async function send(){
  if(busy||finished)return;
  requestId.current??=crypto.randomUUID();
  setBusy(true);
  try{
   const response=await fetch('/api/admin/stage5-mail',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:requestId.current}),
   });
   if(response.status===403){
    setStatus('オーナーの二要素再認証後に操作してください。');
    return;
   }
   const result=await response.json();
   if(result.outcome==='accepted'){
    setStatus('配信サービスが受け付けました。受信箱で到達を確認してください。');
    setFinished(true);
   }else if(result.outcome==='deferred'||result.outcome==='usage-unconfirmed'||result.outcome==='disabled'){
    setStatus('試験送信は保留されました。送信枠と試験設定を確認してください。');
   }else{
    setStatus('配信結果を確認できません。通知履歴と配信サービスの記録を照合してください。');
    setFinished(true);
   }
  }catch{
   setStatus('配信結果を確認できません。通知履歴と配信サービスの記録を照合してください。');
   setFinished(true);
  }finally{
   setBusy(false);
  }
 }

 return <div>
  <p>{warning?'検証用のDB容量警告を、承認済みの試験宛先1件に送信します。':'架空契約の成立通知を、承認済みの試験宛先1件に送信します。'}</p>
  <button type="button" disabled={busy||finished} onClick={send}>{warning?'検証用のDB容量警告を送信':'検証用の契約成立通知を送信'}</button>
  {status&&<p role="status">{status}</p>}
 </div>;
}
