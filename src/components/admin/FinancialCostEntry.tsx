'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
const categories={domain:'ドメイン',hosting:'ホスティング',database:'DB',storage:'ストレージ',payments:'決済',email:'メール',api:'API',direct:'直接費'};
export function DomainAnnualCostEntry({site}:{site:string}){
 const router=useRouter(),lock=useRef(false);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function save(form:HTMLFormElement){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  const fields=new FormData(form);
  const data={site,domain:fields.get('domain'),reference:fields.get('reference'),coverageOn:fields.get('coverageOn'),
   paidOn:fields.get('paidOn'),yen:Number(fields.get('yen'))};
  try{
   const response=await fetch('/api/admin/domain-annual-cost',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
   const body=await response.json();
   if(response.status>=500||response.ok&&body.saved!==true)throw Error();
   if(!response.ok){setMessage(body.error??'支出の記録を確認してください。');return;}
   form.reset();setMessage('年額原価を記録しました。');router.refresh();
  }catch{setMessage('登録結果を確認できません。同じ取引参照番号と入力内容で再確認してください。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <details><summary>確認済みのドメイン年額を記録</summary>
  <p>利用開始月から12か月に配分します。実支出は支払日に一度だけ計上します。オーナー再認証が必要です。</p>
  <form onSubmit={event=>{event.preventDefault();void save(event.currentTarget);}}>
   <fieldset disabled={busy}>
    <label>接続済みドメイン <input name="domain" required maxLength={253}/></label>
    <label>取引参照番号 <input name="reference" required minLength={4} maxLength={100} pattern="[a-zA-Z0-9_.:\\-]{4,100}"/></label>
    <label>利用開始日 <input name="coverageOn" type="date" required/></label>
    <label>支出日 <input name="paidOn" type="date" required/></label>
    <label>支出額（円） <input name="yen" type="number" min="0" max="2500" step="1" required/></label>
   </fieldset>
   <button className="admin-btn" disabled={busy}>記録する</button>
  </form>{message&&<p role="status">{message}</p>}
 </details>;
}
export function FinancialCostEntry({site,month}:{site:string|null;month:string}){
 const router=useRouter(),lock=useRef(false);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [command,setCommand]=useState<Record<string,unknown>|null>(null);
 async function save(form:HTMLFormElement){
  if(lock.current)return;
  const fields=new FormData(form),cash=Number(fields.get('cash')??0);
  const data=command??{id:crypto.randomUUID(),site,month:fields.get('month'),category:fields.get('category'),
   basis:fields.get('basis'),amount:Number(fields.get('amount')),cash,paidOn:cash?fields.get('paidOn'):null,description:fields.get('description')};
  lock.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/admin/financial-costs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
   const body=await response.json();
   if(response.status>=500||response.ok&&(body.data?.saved!==true||body.data.requestId!==data.id))throw Error();
   if(!response.ok){setCommand(null);setMessage(body.error??'原価の入力を確認してください。');return;}
   setCommand(null);form.reset();setMessage('原価の記録を保存しました。');router.refresh();
  }catch{setCommand(data);setMessage('結果が不明です。同じ記録を再確認できます。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <details><summary>検証用の原価を記録</summary>
  <p>オーナー再認証が必要です。実績と推定を選び、支出済みの場合は実支出額と支出日を入力してください。</p>
  <form onSubmit={event=>{event.preventDefault();void save(event.currentTarget);}}>
   <fieldset disabled={busy||Boolean(command)}>
    <label>利用月 <input name="month" type="month" defaultValue={month} required/></label>
    <label>原価区分 <select name="category">{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label>根拠 <select name="basis"><option value="actual">実績</option><option value="estimate">推定</option></select></label>
    <label>原価（円） <input name="amount" type="number" min="0" max="100000000" step="1" required/></label>
    <label>実支出（円） <input name="cash" type="number" min="0" max="100000000" step="1" defaultValue="0"/></label>
    <label>支出日 <input name="paidOn" type="date"/></label>
    <label>内訳・出典 <textarea name="description" maxLength={1000} required/></label>
   </fieldset>
   <button className="admin-btn" disabled={busy}>{command?'同じ原価記録を再確認':'記録する'}</button>
  </form>{message&&<p role="status">{message}</p>}
 </details>;
}
