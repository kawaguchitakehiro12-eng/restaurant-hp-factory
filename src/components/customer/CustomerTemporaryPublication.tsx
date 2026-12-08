'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';

export function CustomerTemporaryPublication({siteId,revision,visible,reviewItems,editPath,versioned=false}:{siteId:string;revision:string|null;visible:boolean;reviewItems:string[];editPath:string;versioned?:boolean}){
 const router=useRouter(),lock=useRef(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [name,setName]=useState('');
 async function saveName(){
  if(lock.current||!name.trim())return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/service-ledger/'+encodeURIComponent(siteId)+'/publication',{
    method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name}),signal:AbortSignal.timeout(15000),
   });
   const body=await response.json();
   if(!response.ok||body.saved!==true){setMessage(body.error??'店舗名を保存できません。');return;}
   setMessage('店舗名を保存しました。');router.refresh();
  }catch{setMessage('店舗名の保存結果を確認できません。');}
  finally{lock.current=false;setBusy(false);}
 }
 async function update(next:boolean){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/service-ledger/'+encodeURIComponent(siteId)+'/publication',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:next,revision:next?revision:null}),signal:AbortSignal.timeout(15000),
   });
   const body=await response.json();
   if(!response.ok||body.data?.visible!==next){setMessage(body.error??'最新の公開状態を確認してください。');return;}
   setMessage(next?'仮URLで公開しました。':'非公開にしました。');
  }catch{setMessage('公開結果を確認できません。画面を再読み込みして確認してください。');}
  finally{router.refresh();lock.current=false;setBusy(false);}
 }
 return <section id="publication" className="admin-card"><h2>仮URLでの公開設定</h2>
  <button type="button" className="admin-btn" disabled={busy||(!visible&&(!revision||reviewItems.length>0))} onClick={()=>void update(!visible)}>
   {visible?'非公開にする':'仮URLで公開する'}
  </button>
  {versioned&&visible&&<button type="button" className="admin-btn" disabled={busy||!revision||reviewItems.length>0} onClick={()=>void update(true)}>保存済みの変更を公開する</button>}
  {versioned&&visible&&<p>編集内容を保存しても、公開操作をするまで現在のHPが表示されます。</p>}
  {!visible&&!revision&&<p>公開する内容を先に保存してください。</p>}
  {reviewItems.length>0&&<div><p>公開に必要な項目を入力してください。</p><ul>{reviewItems.map(item=><li key={item}>{item}</li>)}</ul>
   {reviewItems.includes('店舗名')&&<form onSubmit={event=>{event.preventDefault();void saveName();}}>
    <label>店舗名 <input value={name} onChange={event=>setName(event.target.value)} maxLength={100} required/></label>
    <button type="submit" className="admin-btn" disabled={busy||!name.trim()}>店舗名を保存</button>
   </form>}
   <Link href={editPath}>ホームページを編集</Link></div>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
