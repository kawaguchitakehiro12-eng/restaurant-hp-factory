'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';

const states={unreviewed:'未対応',contacted:'督促中',promised:'支払約束',partial:'一部回収',collected:'全額回収',abandoned:'回収断念',adjusted:'減額・取消等で精算',
 partial_adjusted:'一部入金・減額等で精算'} as const;
const attempts:Record<string,string>={normal:'20日通常決済',retry_1:'25日再請求',retry_2:'翌々月5日再請求',customer:'顧客支払い',manual:'運営の手動決済'};
const paymentStates:Record<string,string>={pending:'予約済み',processing:'処理中',unknown:'結果不明',requires_action:'本人認証待ち',succeeded:'成功',failed:'失敗',blocked:'送信停止'};
type Step='contacted'|'promised'|'abandoned';
type Entry={id:string;step:Step;note:string;promised_on:string|null;recorded_at:string;actor_id:string};
type Row={id:string;period:string;dueOn:string;balanceYen:number;paidYen:number;refundedYen:number;creditedYen:number;lastEventId:string|null;
 price:{netYen:number;taxYen:number;grossYen:number};state:keyof typeof states;history:Entry[];
 attempts:{sequence:number;kind:string;state:string;amount_yen:number;created_at:string;resolved_at:string|null}[]};
type Page={items:Row[];nextBefore:string|null;role:'owner'|'staff'};
const yen=(value:number)=>value.toLocaleString('ja-JP')+'円';
const jst=(value:string)=>new Date(value).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});

export function LedgerCollection({siteId,canWrite}:{siteId:string;canWrite:boolean}){
 const endpoint='/api/service-ledger/'+encodeURIComponent(siteId)+'/collection';
 const [page,setPage]=useState<Page|null>(null),[message,setMessage]=useState('');
 const [selected,setSelected]=useState<Row|null>(null),[step,setStep]=useState<Step>('contacted');
 const [note,setNote]=useState(''),[date,setDate]=useState(''),[busy,setBusy]=useState(false);
 const [unresolved,setUnresolved]=useState<Record<string,unknown>|null>(null);
 const lock=useRef(false);
 async function fetchPage(before?:string,signal?:AbortSignal){
  const response=await fetch(endpoint+(before?'?before='+encodeURIComponent(before):''),{cache:'no-store',signal});
  if(!response.ok)throw Error();
  const {data}=await response.json();
  if(!data||!Array.isArray(data.items)||!['owner','staff'].includes(data.role))throw Error();
  return data as Page;
 }
 useEffect(()=>{
  const controller=new AbortController();
  void fetch(endpoint,{cache:'no-store',signal:controller.signal}).then(async response=>{
   if(!response.ok)throw Error();
   const {data}=await response.json();
   if(!Array.isArray(data?.items))throw Error();
   if(!controller.signal.aborted)setPage(data);
  }).catch(()=>{if(!controller.signal.aborted)setMessage('回収履歴を取得できません。');});
  return()=>controller.abort();
 },[endpoint]);
 async function load(before?:string){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  try{const data=await fetchPage(before,AbortSignal.timeout(15000));
   setPage(current=>before&&current?{...data,items:[...current.items,...data.items.filter(row=>!current.items.some(previous=>previous.id===row.id))]}:data);
   if(!before)setSelected(current=>data.items.find(row=>row.id===current?.id)??current);
  }catch{setMessage('回収履歴を取得できません。');}
  finally{lock.current=false;setBusy(false);}
 }
 async function save(){
  if(lock.current||!selected||!note.trim())return;
  const command=unresolved??{invoiceId:selected.id,lastEventId:selected.lastEventId,requestId:crypto.randomUUID(),
   step,promisedOn:step==='promised'?date:null,note};
  lock.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(15000)});
   const {data,error}=await response.json();
   if(response.status>=500||response.ok&&(data?.saved!==true||data.requestId!==command.requestId))throw Error();
   if(!response.ok){setUnresolved(null);setMessage(error??'入力と履歴を確認してください。');return;}
   setUnresolved(null);setSelected(null);setNote('');setDate('');
   setMessage('回収履歴を保存しました。');
   await fetchPage(undefined,AbortSignal.timeout(15000)).then(setPage,()=>setMessage('保存しました。最新の履歴を再取得してください。'));
  }catch{setUnresolved(command);setMessage('結果を確認できません。同じ操作を再確認できます。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="admin-card"><h2>月別の回収状況と履歴</h2>
  <button type="button" className="admin-btn" disabled={busy} onClick={()=>void load()}>最新の回収履歴を取得</button>
  {message&&<p role="status">{message}</p>}
  {page?.items.length===0&&<p>正式未収の履歴はありません。</p>}
  {page?.items.map(row=><details key={row.id}>
   <summary>{row.period.slice(0,7)}分 ／ {states[row.state]} ／ 残額 {yen(row.balanceYen)}</summary>
   <p>請求 {yen(row.price.grossYen)}（税 {yen(row.price.taxYen)}）／ 入金 {yen(row.paidYen)} ／ 返金 {yen(row.refundedYen)} ／ 減額 {yen(row.creditedYen)}</p>
   <h3>決済履歴</h3>
   <ul>{row.attempts.map(item=><li key={item.sequence}>{attempts[item.kind]??item.kind} ／ {paymentStates[item.state]??item.state} ／ {yen(item.amount_yen)} ／ {jst(item.resolved_at??item.created_at)}</li>)}</ul>
   <h3>回収履歴</h3>
   <ul>{row.history.map(item=><li key={item.id}>{jst(item.recorded_at)} ／ {states[item.step]}{item.promised_on&&' ／ 支払約束日 '+item.promised_on}<p>{item.note}</p></li>)}</ul>
   {canWrite&&row.balanceYen>0&&<button type="button" className="admin-btn" disabled={busy||Boolean(unresolved)}
    onClick={()=>{setSelected(row);setNote('');setDate('');setStep('contacted');}}>この月の回収状況を記録</button>}
  </details>)}
  {page?.nextBefore&&<button type="button" className="admin-btn" disabled={busy} onClick={()=>void load(page.nextBefore!)}>以前の月を表示</button>}
  <p><Link href={'/admin/ledger/'+encodeURIComponent(siteId)+'#ledger-documents'}>請求・領収・訂正証憑</Link></p>
  {selected&&<form onSubmit={event=>{event.preventDefault();void save();}}>
   <h3>{selected.period.slice(0,7)}分の回収状況</h3>
   <label>対応 <select value={step} disabled={busy||Boolean(unresolved)} onChange={event=>setStep(event.target.value as Step)}>
    <option value="contacted">督促中</option><option value="promised">支払約束</option>{page?.role==='owner'&&<option value="abandoned">回収断念</option>}</select></label>
   {step==='abandoned'&&<p>回収対応の記録です。請求残額や債権は変更されません。</p>}
   {step==='promised'&&<label>支払約束日 <input required type="date" value={date} disabled={busy||Boolean(unresolved)} onChange={event=>setDate(event.target.value)}/></label>}
   <label>回収メモ <textarea required maxLength={2000} value={note} disabled={busy||Boolean(unresolved)} onChange={event=>setNote(event.target.value)}/></label>
   <button className="admin-btn" disabled={busy||!note.trim()}>{unresolved?'同じ操作を再確認':'回収状況を保存'}</button>
  </form>}
 </section>;
}
