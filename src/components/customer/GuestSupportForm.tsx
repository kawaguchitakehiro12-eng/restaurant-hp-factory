'use client';
import {useRef,useState} from 'react';

function readPicture(file:File){
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(Error('IMAGE_READ'));
  reader.onerror=()=>reject(Error('IMAGE_READ'));
  reader.readAsDataURL(file);
 });
}
type Submission={id:string;email:string;subject:string;body:string;pictures:string[]};
export function GuestSupportForm(){
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[pending,setPending]=useState<Submission|null>(null);
 const lock=useRef(false);
 async function submit(form:HTMLFormElement){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  let submission=pending;
  try{
   if(!submission){
    const fields=new FormData(form);
    const files=fields.getAll('pictures').filter((value):value is File=>value instanceof File&&value.size>0);
    if(files.length>3||files.some(file=>file.size>600_000)){
     setMessage('画像は3枚まで、1枚600KB以内です。');return;
    }
    submission={id:crypto.randomUUID(),email:String(fields.get('email')),subject:String(fields.get('subject')),
     body:String(fields.get('body')),pictures:await Promise.all(files.map(readPicture))};
   }
   const response=await fetch('/api/guest-support',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(submission),signal:AbortSignal.timeout(15000)});
   const result=await response.json();
   if(response.status>=500||response.ok&&(result.received!==true||result.id!==submission.id))throw Error('RECEIPT_UNKNOWN');
   if(!response.ok){setMessage(result.error??'入力内容を確認してください。');return;}
   setPending(null);form.reset();setMessage('受け付けました。受付番号 '+submission.id);
  }catch{
   setPending(submission);setMessage(submission?'受付結果を確認できません。同じ内容で受付を再確認できます。':'画像を読み込めませんでした。');
  }finally{lock.current=false;setBusy(false);}
 }
 return <form onSubmit={event=>{event.preventDefault();void submit(event.currentTarget);}}>
  <fieldset disabled={busy||Boolean(pending)}>
   <label>検証用メールアドレス <input type="email" name="email" placeholder="example@example.invalid" maxLength={254} required/></label>
   <label>件名 <input name="subject" maxLength={200} required/></label>
   <label>ログイン時の状況 <textarea name="body" maxLength={4000} required/></label>
   <label>画面の画像（任意、3枚まで） <input type="file" name="pictures" accept="image/jpeg,image/png,image/webp" multiple/></label>
  </fieldset>
  <button className="admin-btn" disabled={busy}>{pending?'受付を再確認':'送信する'}</button>
  <p role="status">{message}</p>
 </form>;
}
