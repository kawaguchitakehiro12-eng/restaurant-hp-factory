'use client';

import Link from 'next/link';
import {useRef,useState} from 'react';

type Phase='collect'|'stage'|'finish'|'done';
type RestoreCursor={offset:number;manifestSha256:string};
const titles:Record<Exclude<Phase,'done'>,string>={
 collect:'バックアップを照合',
 stage:'復元用の画像を照合',
 finish:'隔離台帳を確定',
};

export function ImageBackupControl(){
 const lock=useRef(false);
 const [generation,setGeneration]=useState('');
 const [started,setStarted]=useState(false);
 const [phase,setPhase]=useState<Phase>('collect');
 const [after,setAfter]=useState<string|null>(null);
 const [cursor,setCursor]=useState<RestoreCursor|null>(null);
 const [copied,setCopied]=useState(0);
 const [staged,setStaged]=useState(0);
 const [status,setStatus]=useState<'idle'|'busy'|'reauth'|'retirement-conflict'|'unconfirmed'>('idle');
 const validName=/^qa-[a-z0-9-]{1,64}$/.test(generation);

 async function advance(){
  if(lock.current||phase==='done'||!validName)return;
  lock.current=true;
  setStarted(true);
  setStatus('busy');
  try{
   let pageAfter=after, pageCursor=cursor, totalCopied=copied, totalStaged=staged;
   for(;;){
    const dataForPage=phase==='collect'?{after:pageAfter}:phase==='stage'?
     {offset:pageCursor?.offset??null,manifestSha256:pageCursor?.manifestSha256??null}:{};
    const response=await fetch('/api/admin/image-backup',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({action:phase,generation,...dataForPage}),signal:AbortSignal.timeout(55000),
    });
    if(response.status===401||response.status===403){setStatus('reauth');return;}
    const data=await response.json();
    if(response.status===409&&data.state==='retirement-conflict'){setStatus('retirement-conflict');return;}
    if(!response.ok||data.testOnly!==true)throw Error();
    if(phase==='collect'){
     const next=data.nextAfter;
     if(data.state!=='verified'||!Number.isInteger(data.count)||data.count<0||data.count>16||
      totalCopied+data.count>1500||(next!==null&&(typeof next!=='string'||!next||next.length>200||
       next===pageAfter||data.count!==16||totalCopied+data.count>=1500)))throw Error();
     totalCopied+=data.count;
     pageAfter=next;
     setCopied(totalCopied);
     setAfter(pageAfter);
     if(next===null){setPhase('stage');break;}
    }else if(phase==='stage'){
     const next=data.next;
     if(data.state!=='staged'||!Number.isInteger(data.verified)||data.verified<0||data.verified>16||
      totalStaged+data.verified>copied||(next!==null&&(!next||next.offset!==(pageCursor?.offset??0)+16||next.offset>=1500||
       typeof next.manifestSha256!=='string'||!/^[a-f0-9]{64}$/.test(next.manifestSha256)||
       (pageCursor!==null&&next.manifestSha256!==pageCursor.manifestSha256)||data.verified!==16))||
      (next===null&&totalStaged+data.verified!==copied))throw Error();
     totalStaged+=data.verified;
     pageCursor=next;
     setStaged(totalStaged);
     setCursor(pageCursor);
     if(next===null){setPhase('finish');break;}
    }else{
     if(data.state!=='restored'||data.publicationAuthorized!==false||data.verified!==staged||data.excluded!==0)throw Error();
     setPhase('done');
     break;
    }
   }
   setStatus('idle');
  }catch{setStatus('unconfirmed');}
  finally{lock.current=false;}
 }

 function changeGeneration(){
  if(lock.current)return;
  setGeneration('');
  setStarted(false);
  setPhase('collect');
  setAfter(null);
  setCursor(null);
  setCopied(0);
  setStaged(0);
  setStatus('idle');
 }

 return <section className="admin-card">
  <h2>隔離店舗の画像バックアップ・復元</h2>
  <label>バックアップ世代名 <input value={generation} placeholder="qa-20261206" maxLength={67}
   disabled={started} onChange={event=>setGeneration(event.target.value)}/></label>
  <p role="status">バックアップ照合 {copied}件・復元画像照合 {staged}件{phase==='done'?'・隔離台帳確定済み':''}</p>
  {phase!=='done'&&<button type="button" className="admin-btn" disabled={!validName||status==='busy'||status==='reauth'||status==='retirement-conflict'} onClick={()=>void advance()}>
   {status==='busy'?'処理中…':titles[phase]}
  </button>}
  {status==='reauth'&&<p role="alert">認証を確認できなかったため、今回の操作は実行されませんでした。<Link href="/admin/security" target="_blank" rel="noopener noreferrer">別タブで二要素再認証</Link>を済ませてください。 <button type="button" onClick={()=>setStatus('idle')}>再認証済み</button></p>}
  {started&&status!=='busy'&&<button type="button" className="admin-btn" onClick={changeGeneration}>別の世代を指定</button>}
  {status==='retirement-conflict'&&<p role="alert">削除予約済みの画像が含まれるため、この世代の復元を停止しました。</p>}
  {status==='unconfirmed'&&<p role="alert">結果を確認できませんでした。同じページを再照合できます。</p>}
 </section>;
}
