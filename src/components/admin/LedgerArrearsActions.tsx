'use client';
import {useRouter} from 'next/navigation';
import {useRef,useState} from 'react';

type Notice={id:string;email_sent_at:string|null;portal_published_at:string|null;executed_at:string|null;kind:string};
const labels={notice:'事前通知を登録',suspend:'公開停止',resume:'入金後に公開再開',force_end:'月末の強制解約を決定',force_withdraw:'強制解約の決定を取り消す',
 emergency_suspend:'緊急公開停止',emergency_force_end:'緊急公開停止と月末の強制解約を決定',
 emergency_hold_edit:'緊急時の編集を停止',emergency_release_edit:'緊急時の編集停止を解除'} as const;
const categories={terms:'規約違反',illegal:'違法内容',rights:'権利侵害',impersonation:'なりすまし',security:'セキュリティ上の事案',misuse:'用途違反'} as const;
type Action=keyof typeof labels;

export function LedgerArrearsActions({siteId,contractId,revision,notices,canManageEditHold,editHeld,releaseOnly}:{siteId:string;contractId:string;revision:number;notices:Notice[];canManageEditHold:boolean;editHeld:boolean|null;releaseOnly:boolean}){
 const router=useRouter(),lock=useRef(false);
 const [action,setAction]=useState<Action>(releaseOnly?'emergency_release_edit':'notice'),[kind,setKind]=useState('suspend'),[notice,setNotice]=useState('');
 const [category,setCategory]=useState('terms');
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [uncertain,setUncertain]=useState<string|null>(null);
 const endpoint='/api/service-ledger/'+encodeURIComponent(siteId);
 const eligible=notices.filter(n=>n.kind===action&&!n.executed_at&&n.email_sent_at&&n.portal_published_at);
 const needsNotice=action==='suspend'||action==='force_end';
 const emergency=action==='emergency_suspend'||action==='emergency_force_end';
 const selected=eligible.some(n=>n.id===notice)?notice:'';
 async function execute(){
  if(lock.current||uncertain||!reason.trim()||needsNotice&&!selected||!window.confirm(labels[action]+'を実行しますか？'))return;
  lock.current=true;setBusy(true);setMessage('');
  const requestId=crypto.randomUUID();
  const data={action,reason,requestId,revision,contractId,
   ...(action==='notice'?{kind,noticeId:crypto.randomUUID()}:needsNotice?{noticeId:selected}:emergency?{category}:{})};
  try{
   const r=await fetch(endpoint+'/arrears',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
   const body=await r.json();
   if(r.status>=500||r.ok&&(body.data?.saved!==true||body.data.requestId!==requestId))throw Error();
   if(!r.ok){setMessage(body.error??'状態を確認してください。');return;}
   setReason('');setMessage('操作を台帳に記録しました。');router.refresh();
  }catch{setUncertain(requestId);setMessage('結果を確認できません。再実行する前に記録を照合してください。');}
  finally{lock.current=false;setBusy(false);}
 }
 async function reconcile(){
  if(lock.current||!uncertain)return;
  lock.current=true;setBusy(true);
  try{
   const r=await fetch(endpoint+'?requestId='+encodeURIComponent(uncertain),{cache:'no-store',signal:AbortSignal.timeout(15000)});
   const body=await r.json();
   if(!r.ok||body.data?.saved!==true||body.data.requestId!==uncertain)throw Error();
   setUncertain(null);setReason('');setMessage('操作記録を確認しました。');router.refresh();
  }catch{setMessage('操作記録を確認できません。時間をおいて照合してください。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="admin-card"><h2>{releaseOnly?'緊急時の編集制限':'未収・緊急時の運営操作'}</h2>
  <p>事前通知と猶予期間、現在の未収を台帳で再判定します。重要操作にはオーナー再認証が必要です。</p>
  {canManageEditHold&&<p>編集制限 {editHeld===null?'確認できません':editHeld?'停止中':'適用なし'}</p>}
  <form onSubmit={event=>{event.preventDefault();void execute();}}>
   <label>操作 <select value={action} disabled={busy||Boolean(uncertain)} onChange={event=>setAction(event.target.value as Action)}>
    {Object.entries(labels).filter(([key])=>releaseOnly?key==='emergency_release_edit':
     canManageEditHold||!['emergency_hold_edit','emergency_release_edit'].includes(key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   {action==='notice'&&<label>通知種別 <select value={kind} onChange={event=>setKind(event.target.value)}><option value="suspend">公開停止</option><option value="force_end">強制解約</option></select></label>}
   {emergency&&<><p>公開を直ちに停止します。強制解約を選択した場合は当月末に契約が終了します。</p>
    <label>緊急対応の区分 <select value={category} onChange={event=>setCategory(event.target.value)}>
     {Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></>}
   {needsNotice&&<label>配信済み通知 <select value={selected} required onChange={event=>setNotice(event.target.value)}>
    <option value="">選択してください</option>{eligible.map(n=><option key={n.id} value={n.id}>{new Date(n.email_sent_at!).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}の通知</option>)}</select></label>}
   <label>{action==='notice'?'事前通知に表示する理由':'監査に記録する理由'} <textarea value={reason} required maxLength={2000} disabled={busy||Boolean(uncertain)} onChange={event=>setReason(event.target.value)}/></label>
   <button className="admin-btn" disabled={busy||Boolean(uncertain)||!reason.trim()||needsNotice&&!selected}>{labels[action]}</button>
  </form>
  {uncertain&&<button type="button" className="admin-btn" disabled={busy} onClick={()=>void reconcile()}>操作記録を照合</button>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
