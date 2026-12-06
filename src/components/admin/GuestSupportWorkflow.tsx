'use client';
import {useRouter} from 'next/navigation';
import {useRef,useState} from 'react';

const statuses={open:'未対応',in_progress:'対応中',closed:'対応完了'} as const;
type State=keyof typeof statuses;
type Entry={revision:number;state:State;replyDraft:string|null;createdAt:string};
type Command={requestId:string;revision:number;state:string;draft:string};
export type GuestWorkflow={revision:number;state:State;history:Entry[]};

export function GuestSupportWorkflow({ticket,workflow}:{ticket:string;workflow:GuestWorkflow}){
 const router=useRouter(),lock=useRef(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[pending,setPending]=useState<Command|null>(null);
 async function save(form:HTMLFormElement){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  const fields=new FormData(form);
  const command=pending??{requestId:crypto.randomUUID(),revision:workflow.revision,state:String(fields.get('state')),draft:String(fields.get('draft'))};
  try{
   const response=await fetch('/api/admin/guest-support/'+encodeURIComponent(ticket)+'/workflow',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(15000),
   });
   const data=await response.json();
   if(response.status>=500||response.ok&&(data.saved!==true||data.requestId!==command.requestId))throw Error('RESULT_UNKNOWN');
   if(!response.ok){setMessage(data.error??'最新の状態を確認してください。');return;}
   setPending(null);form.reset();setMessage('対応履歴を保存しました。');router.refresh();
  }catch{setPending(command);setMessage('結果が不明です。同じ内容で保存を再確認できます。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section>
  <h2>対応履歴</h2>
  <form onSubmit={event=>{event.preventDefault();void save(event.currentTarget);}}>
   <fieldset disabled={busy||Boolean(pending)}>
    <label>対応状態 <select name="state" defaultValue={workflow.state}>
     {Object.entries(statuses).map(([state,label])=><option key={state} value={state}>{label}</option>)}
    </select></label>
    <label>返信案（運営内部用） <textarea name="draft" rows={4} maxLength={4000}/></label>
   </fieldset>
   <button className="admin-btn" disabled={busy}>{pending?'保存を再確認':'対応履歴を保存'}</button>
  </form>
  <p role="status">{message}</p>
  {workflow.history.length>0&&<ol>{workflow.history.map(entry=><li key={entry.revision}>
   <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}</time>
   {' '+statuses[entry.state]}
   {entry.replyDraft&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{entry.replyDraft}</p>}
  </li>)}</ol>}
 </section>;
}
