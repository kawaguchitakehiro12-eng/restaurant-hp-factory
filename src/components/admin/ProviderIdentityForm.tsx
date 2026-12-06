'use client';
import {useRouter} from 'next/navigation';
import {useRef,useState} from 'react';

type Profile={entityType:'sole_proprietor'|'corporation';legalName:string;tradeName?:string;address:string};
type Command={id:string;revision:number;entityType:string;legalName:string;tradeName:string;address:string;reason:string};

export function ProviderIdentityForm({revision,profile}:{revision:number;profile:Profile|null}){
 const router=useRouter(),lock=useRef(false);
 const [busy,setBusy]=useState(false),[pending,setPending]=useState<Command|null>(null),[message,setMessage]=useState('');
 async function save(form:HTMLFormElement){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  const fields=new FormData(form);
  const value=(name:string)=>String(fields.get(name)??'');
  const command=pending??{id:crypto.randomUUID(),revision,entityType:value('entityType'),legalName:value('legalName'),
   tradeName:value('tradeName'),address:value('address'),reason:value('reason')};
  try{
   const result=await fetch('/api/admin/provider-identity',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(command),signal:AbortSignal.timeout(15000)});
   const body=await result.json();
   if(result.status>=500||result.ok&&(body.saved!==true||body.id!==command.id))throw Error('RESULT_UNKNOWN');
   if(!result.ok){setMessage(body.error??'変更内容を確認してください。');return;}
   setPending(null);setMessage('事業者情報を登録しました。');router.refresh();
  }catch{setPending(command);setMessage('結果が不明です。同じ登録内容で再確認できます。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <form onSubmit={event=>{event.preventDefault();void save(event.currentTarget);}}>
  <fieldset disabled={busy||Boolean(pending)}>
   <label>事業形態 <select name="entityType" defaultValue={profile?.entityType??'sole_proprietor'}>
    <option value="sole_proprietor">個人事業主</option><option value="corporation">法人</option>
   </select></label>
   <label>氏名または法人名 <input name="legalName" required maxLength={300} defaultValue={profile?.legalName}/></label>
   <label>屋号 <input name="tradeName" maxLength={120} defaultValue={profile?.tradeName}/></label>
   <label>事業者住所 <input name="address" required maxLength={300} defaultValue={profile?.address}/></label>
   <label>登録・変更の理由 <input name="reason" required maxLength={500}/></label>
  </fieldset>
  <button className="admin-btn" disabled={busy}>{pending?'登録を再確認':'事業者情報を登録'}</button>
  <p role="status">{message}</p>
 </form>;
}
