'use client';
import {useRef,useState} from 'react';
import {projectApplicationReviewV4,type ApplicationReviewV4} from '@/lib/service-ledger/application-review-v4';
import {CONTRACT_CONSENT_KEYS,CONTRACT_CONSENT_LABELS} from '@/lib/service-ledger/contract-consents';
import {SandboxCardRegistration} from './SandboxCardRegistration';

type Offer = NonNullable<ApplicationReviewV4['offer']>;
const yen = (amount:number) => amount.toLocaleString('ja-JP')+'円';

function ConsentFields({offer,corporate,token,revision,enabled,cardEnabled}:{offer:Offer;corporate:boolean;token:string;revision:number;enabled:boolean;cardEnabled:boolean}){
 const [checked,setChecked]=useState<Partial<Record<typeof CONTRACT_CONSENT_KEYS[number],boolean>>>({});
 const [signature,setSignature]=useState('');
 const [authority,setAuthority]=useState(false);
 const [savedConsentId,setSavedConsentId]=useState('');
 const [status,setStatus]=useState<'idle'|'saving'|'saved'|'unknown'|'conflict'|'invalid'>('idle');
 const pending=useRef<{requestId:string;body:string}|null>(null);
 const saving=useRef(false);
 const complete=CONTRACT_CONSENT_KEYS.every(key=>checked[key]===true)&&signature.trim().length>0&&(!corporate||authority);
 async function save(){
  if(!enabled||!complete||saving.current||status==='saved'||status==='conflict')return;
  if(!pending.current){
   const requestId=crypto.randomUUID();
   pending.current={requestId,body:JSON.stringify({token,requestId,offerId:offer.id,draftRevision:revision,signatureName:signature.trim(),
    corporateAuthority:corporate?authority:null,consents:checked,reuseExistingCard:false})};
  }
  const attempt=pending.current;
  saving.current=true;
  setStatus('saving');
  try{
   const response=await fetch('/api/applications/preconsent',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:attempt.body,signal:AbortSignal.timeout(15000)});
   const result=await response.json();
   if(response.ok&&result.outcome==='saved'&&result.consentId===attempt.requestId){setSavedConsentId(attempt.requestId);setStatus('saved');}
   else if(response.status===409)setStatus('conflict');
   else if(response.status===400){pending.current=null;setStatus('invalid');}
   else setStatus('unknown');
  }catch{setStatus('unknown');}
  finally{saving.current=false;}
 }
 const locked=status==='saving'||status==='unknown'||status==='saved'||status==='conflict';
 return <>
  <p>テスト用契約条件 {offer.version}</p>
  <fieldset disabled={locked} style={{display:'grid',gap:12}}>
   <legend>カード登録前の確認項目（プレビュー）</legend>
   {CONTRACT_CONSENT_KEYS.map(key=>{
    const legal=key==='terms'||key==='privacy'?offer[key]:null;
    const label=CONTRACT_CONSENT_LABELS[key];
    const detail=key==='monthly_price'?yen(offer.price.grossYen):key==='minimum_total'?yen(offer.price.grossYen*6)+'（税込）':null;
    return <div key={key}>
     {legal&&<details><summary>{label}（{legal.version}）</summary><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{legal.text}</p></details>}
     <label><input type="checkbox" checked={checked[key]===true} onChange={event=>setChecked({...checked,[key]:event.target.checked})}/> {label}{detail&&' '+detail}を確認しました</label>
    </div>;
   })}
   <label>署名氏名 <input className="admin-form-input" type="text" maxLength={200} value={signature} onChange={event=>setSignature(event.target.value)}/></label>
   {corporate&&<label><input type="checkbox" checked={authority} onChange={event=>setAuthority(event.target.checked)}/> 法人を代表して申し込む権限があります</label>}
  </fieldset>
  {enabled&&<button type="button" className="admin-btn" disabled={!complete||status==='saving'||status==='saved'||status==='conflict'} onClick={()=>void save()}>
   {status==='unknown'?'同じ同意の保存結果を確認':'テスト用の同意を保存'}
  </button>}
  {status==='saved'&&cardEnabled&&savedConsentId&&<SandboxCardRegistration token={token} consentId={savedConsentId}/>}
  <p role="status">{status==='saved'?(cardEnabled?'テスト用の同意を保存しました。':'テスト用の同意を保存しました。カード登録と契約成立は準備中です。'):
   status==='conflict'?'契約条件または下書きが変更されました。契約条件を取得し直してください。':
   status==='unknown'?'保存結果が不明です。同じ同意の保存結果を確認してください。':
   status==='invalid'?'確認項目と署名を確認してください。':
   status==='saving'?'同意の保存結果を確認中です。':
   enabled?'テスト用の同意を保存できます。カード登録は準備中です。':
   complete?'確認項目の入力が揃いました。入力内容はこの画面内にのみ保持されます。':'確認項目と署名を入力できます。同意の送信とカード登録は準備中です。'}</p>
 </>;
}

export function ApplicationTermsReview({token,revision,corporate}:{token:string;revision:number;corporate:boolean}){
 const [saveEnabled,setSaveEnabled]=useState(false);
 const [cardEnabled,setCardEnabled]=useState(false);
 const [resumeConsentId,setResumeConsentId]=useState('');
 const [review,setReview]=useState<ApplicationReviewV4|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),lock=useRef(false);
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setReview(null);setSaveEnabled(false);setCardEnabled(false);setResumeConsentId('');setMessage('');try{const r=await fetch('/api/applications/review',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),signal:AbortSignal.timeout(15000)}),body=await r.json();if(!r.ok)throw Error(body.error??'取得できません。');const value=projectApplicationReviewV4(body.data);if(value.draftRevision!==revision)throw Error('申込情報が変更されました。下書きを確認し直してください。');setSaveEnabled(body.preconsentEnabled===true&&!['created','verified'].includes(value.cardState));setCardEnabled(body.cardRegistrationEnabled===true&&body.completionEnabled===true);setResumeConsentId(typeof body.resumeConsentId==='string'?body.resumeConsentId:'');setReview(value);}catch(error){setMessage(error instanceof Error?error.message:'契約条件を確認できません。');}finally{lock.current=false;setBusy(false);}}
 return <section className="admin-card" style={{marginTop:20}}>
  <h2>契約条件の確認</h2>
  <button className="admin-btn" type="button" disabled={busy} onClick={()=>void load()}>{busy?'確認中…':'契約条件を取得'}</button>
  {message&&<p role="status">{message}</p>}
  {review&&!review.offer&&<p role="status">承認済みの料金・規約が未設定です。申込情報の下書きは保存できます。</p>}
  {review?.offer&&(cardEnabled&&resumeConsentId
   ?<SandboxCardRegistration key={resumeConsentId} token={token} consentId={resumeConsentId}/>
   :<ConsentFields key={review.offer.id} offer={review.offer} corporate={corporate} token={token} revision={revision} enabled={saveEnabled} cardEnabled={cardEnabled}/>)}
 </section>;
}
