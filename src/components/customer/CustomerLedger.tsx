'use client';
import {useEffect,useRef,useState} from 'react';
import {canonicalPortalSnapshot} from '@/lib/service-ledger/portal-snapshot';
import {LedgerDocuments} from '@/components/customer/LedgerDocuments';
import {LedgerCard} from '@/components/customer/LedgerCard';
import {SandboxArrearsPayment} from '@/components/customer/SandboxArrearsPayment';
import {installUnsavedChangesGuard} from '@/lib/browser/unsaved-changes';
type View=ReturnType<typeof canonicalPortalSnapshot>;
const yen=(n:number)=>'¥'+n.toLocaleString('ja-JP');
export function CustomerLedger({siteId,title,section,sandboxArrears=false,sandboxCardChange=false}:{siteId:string;title:string;section:'contract'|'payments';sandboxArrears?:boolean;sandboxCardChange?:boolean}){
 const [view,setView]=useState<View|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[unknown,setUnknown]=useState(false),[confirm,setConfirm]=useState<'cancel'|'withdraw'|null>(null),[reason,setReason]=useState('');
 const lock=useRef(false),pending=useRef<{action:string;data:{reason?:string;contractId:string};requestId:string;revision:number}|null>(null),endpoint='/api/service-ledger/'+encodeURIComponent(siteId);
 useEffect(()=>installUnsavedChangesGuard(()=>Boolean(reason.trim()||pending.current)),[reason]);
 useEffect(()=>{let active=true;const abort=new AbortController();void fetch(endpoint,{credentials:'same-origin',cache:'no-store',signal:abort.signal}).then(async r=>{if(!r.ok)throw Error();const parsed=canonicalPortalSnapshot(await r.json(),siteId);if(active)setView(parsed);}).catch(()=>{if(active)setMessage('契約・請求台帳を取得できません。記録は変更していません。');});return()=>{active=false;abort.abort();};},[endpoint,siteId]);
 async function refresh(){const r=await fetch(endpoint,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error();setView(canonicalPortalSnapshot(await r.json(),siteId));setConfirm(null);}
 async function act(action:string){if(lock.current||unknown||!view?.contract)return;lock.current=true;setBusy(true);setMessage('');const command={action,data:action==='cancel'?{reason,contractId:view.contract.id}:{contractId:view.contract.id},requestId:crypto.randomUUID(),revision:view.contract.revision};pending.current=command;
  try{const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(15000)}),body=await r.json();
   if(!r.ok){if(r.status>=500)setUnknown(true);else pending.current=null;setMessage(body.error??'操作を完了できません。入力は保持しています。');return;}
   if(body.data?.saved!==true||body.data?.requestId!==command.requestId)throw Error('PORTAL_RESULT_UNKNOWN');
   // A successful mutation with failed read-back is still reconciled through its permanent request ID.
   try{await refresh();}catch{setUnknown(true);setMessage('操作は受け付けられましたが再取得できません。操作結果を再確認してください。');return;}
   pending.current=null;setConfirm(null);setReason('');setMessage(action==='reminder'?'案内メール予約を登録しました。解約申請・解約予約ではありません。':action==='reminder_off'?'案内メール予約を取り消しました。':action==='withdraw'?'解約申請を取り消し、既存契約を継続します。':'解約申請を受け付けました。終了月・最終請求月は下記をご確認ください。');
  }catch{setUnknown(true);setMessage('操作結果が不明です。自動再送せず「操作結果を再確認」を押してください。');}finally{lock.current=false;setBusy(false);}
 }
 async function reconcile(){if(lock.current||!pending.current)return;lock.current=true;setBusy(true);
  try{const r=await fetch(endpoint+'?requestId='+encodeURIComponent(pending.current.requestId),{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error();const body=await r.json();if(body.data?.saved!==true){setMessage('受付済みの操作をまだ確認できません。入力とリクエストIDを保持し、時間をおいて確認してください。');return;}await refresh();pending.current=null;setUnknown(false);setConfirm(null);setReason('');setMessage('台帳の操作結果を確認しました。');}
  catch{setMessage('結果をまだ確認できません。自動再送せず、時間をおいて再確認してください。');}finally{lock.current=false;setBusy(false);}
 }
 return <section className="customer-commerce"><h1>{section==='contract'?'契約情報':'お支払い'}</h1><p className="customer-notice">Preview検証用：正本の契約・請求台帳に接続しています。Stripe・メール実送信は未接続です。</p>{message&&<p role="status" className="customer-notice">{message}</p>}{!view&&!message&&<p role="status">読み込み中…</p>}
 {view&&<><button className="admin-btn" disabled={busy||unknown} onClick={()=>void refresh().then(()=>setMessage('台帳を再取得しました。'),()=>setMessage('再取得できません。現在の表示と入力は保持しています。'))}>最新の台帳を取得</button><header className="customer-store-overview"><strong>{title}</strong><dl className="customer-statuses"><div><dt>契約</dt><dd>{view.contractLabel}</dd></div><div><dt>HP公開</dt><dd>{view.publication}</dd></div><div><dt>お支払い</dt><dd>{view.arrearsCount?'正式未収あり':view.outstanding?'未決済あり':view.invoices.length?'未払いなし':'請求履歴なし'}</dd></div></dl></header>
 {section==='contract'&&<><section className="admin-card"><h2>ご契約内容</h2>{view.contract?<dl className="customer-definition"><div><dt>契約状況</dt><dd>{view.contractLabel}</dd></div><div><dt>契約開始日</dt><dd>{view.contract.startOn??'未成立'}</dd></div><div><dt>最低利用期間</dt><dd>契約開始月を含む6か月（終了日：{view.minimumEnd??'成立後に確定'}）</dd></div><div><dt>解約申請可能日</dt><dd>{view.firstCancel??'契約成立後に確定'}</dd></div><div><dt>契約時月額（税込）</dt><dd>{yen(view.contract.price.grossYen)}<small>税別 {yen(view.contract.price.netYen)}／契約時税率 {view.contract.price.taxBps/100}%</small></dd></div><div><dt>契約終了日</dt><dd>{view.contract.endOn??'終了予定なし'}</dd></div>{view.contract.endOn&&<div><dt>最終利用月・通常決済日</dt><dd>{view.contract.endOn.slice(0,7)}分／{view.finalPaymentOn}</dd></div>}<div><dt>規約バージョン</dt><dd>{view.contract.termsVersion||'記録を確認してください'}</dd></div></dl>:<p>このHPの契約成立記録はありません。既存のHP公開状態とは独立して管理します。</p>}</section>
 <section className="admin-card"><h2>解約・案内メール予約</h2><p>解約申請月の末日で終了し、翌月1日00:00（日本時間）からHPの公開・編集を停止します。終了月の料金も翌月20日に決済します。過去の未収金は保持します。</p>
 {view.canRemind&&<><p>最低利用期間中のため解約申請はできません。{view.firstCancel}から申請できます。</p><p>案内メール予約：{view.contract?.reminderOn??'未登録'}。解約申請・解約予約ではありません。</p><button className="admin-btn" disabled={busy||unknown} onClick={()=>void act(view.contract?.reminderOn?'reminder_off':'reminder')}>{view.contract?.reminderOn?'案内メール予約を取り消す':'解約可能月の1日に案内を受け取る'}</button></>}
 {view.canCancel&&<button className="admin-btn" disabled={busy||unknown} onClick={()=>setConfirm('cancel')}>解約申請へ</button>}{view.canWithdraw&&<button className="admin-btn" disabled={busy||unknown} onClick={()=>setConfirm('withdraw')}>解約申請を取り消す</button>}
 {confirm&&<div className="customer-notice"><p>{confirm==='cancel'?'今月末の解約を申請します。未収金があっても申請できます。':'解約申請を取り消し、現在の契約を継続します。'}</p>{confirm==='cancel'&&<label>解約理由（任意）<textarea value={reason} maxLength={2000} disabled={busy||unknown} onChange={e=>setReason(e.target.value)}/></label>}<button className="admin-btn admin-btn--primary" disabled={busy||unknown} onClick={()=>void act(confirm)}>確定する</button><button className="admin-btn" disabled={busy||unknown} onClick={()=>setConfirm(null)}>戻る</button></div>}
 {view.ended&&<p>契約は終了しています。請求履歴・証憑・お問い合わせは引き続き利用できます。</p>}</section></>}
 {section==='payments'&&<><dl className="customer-payment-overview"><div><dt>契約時月額（税込）</dt><dd>{view.contract?yen(view.contract.price.grossYen):'契約未成立'}</dd></div><div><dt>支払い状況</dt><dd>{view.arrearsCount?`正式未収 ${view.arrearsCount}件`:view.outstanding?'未決済あり':'未払いなし'}</dd></div><div><dt>次回通常決済日</dt><dd>{view.nextDue??'作成済み請求に予定なし'}</dd></div><div><dt>未決済残額（税込）</dt><dd>{yen(view.outstanding)}<small>うち正式未収：{yen(view.arrears)}</small></dd></div></dl>
 <LedgerCard siteId={siteId} canChange={!view.ended||view.outstanding>0} sandboxChange={sandboxCardChange&&view.role==='customer'}/>
 {view.role==='customer'&&view.notices.length>0&&<section className="admin-card"><h2>未収に関するお知らせ</h2>
  {view.notices.map(notice=><article key={notice.id}><h3>{notice.kind==='suspend'?'公開停止の事前通知':'強制解約の事前通知'}</h3>
   <time dateTime={notice.publishedAt}>{new Date(notice.publishedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}</time>
   <p>{notice.reason}</p></article>)}
 </section>}
 {sandboxArrears&&view.role==='customer'&&view.invoices.filter(invoice=>invoice.formalArrears&&invoice.state==='issued').map(invoice=>
  <SandboxArrearsPayment key={invoice.id} siteId={siteId} invoice={invoice} refresh={refresh}/>)}
 {view.invoices.length>0&&<dl className="customer-payment-overview" aria-label="このHPの入金集計">
 <div><dt>入金累計</dt><dd>{yen(view.receivedYen)}</dd></div>
 <div><dt>返金累計</dt><dd>{yen(view.returnedYen)}</dd></div>
 <div><dt>返金差引後の入金</dt><dd>{yen(view.netReceivedYen)}</dd></div>
 </dl>}
 <section className="admin-card"><h2>請求・支払い履歴</h2><p>利用月の翌月20日が通常決済日です。20日・25日の失敗は再請求待ちで、最終5日の失敗確定後に正式未収へ計上します。結果不明・処理中は確定失敗としません。</p><div className="customer-table-scroll"><table><thead><tr><th>利用月</th><th>税込請求額</th><th>通常決済日</th><th>入金累計</th><th>返金</th><th>請求減額</th><th>残額</th><th>状態</th></tr></thead><tbody>{[...view.invoices].reverse().map(i=><tr key={i.id}><td>{i.period.slice(0,7)}</td><td>{yen(i.price.grossYen)}</td><td>{i.dueOn}</td><td>{yen(i.paidYen)}</td><td>{yen(i.refundedYen)}</td><td>{yen(i.creditedYen)}</td><td>{yen(i.balanceYen)}</td><td>{i.label}</td></tr>)}</tbody></table></div>{!view.invoices.length&&<p>請求履歴はありません。</p>}{view.arrearsCount>0&&!sandboxArrears&&<p>正式未収の自己支払いはStripe接続後に利用可能です。現時点では課金処理は実行しません。</p>}</section></>}
 <div id="ledger-documents"><LedgerDocuments siteId={siteId}/></div></>}
 {unknown&&<button className="admin-btn" disabled={busy} onClick={()=>void reconcile()}>操作結果を再確認</button>}
 </section>;
}



