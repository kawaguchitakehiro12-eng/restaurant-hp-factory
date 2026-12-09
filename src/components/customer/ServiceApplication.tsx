'use client';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import Link from 'next/link';
import {ApplicationTermsReview} from './ApplicationTermsReview';
import {APPLICATION_FIELDS,applicationToken,parseApplicationProfile,type ApplicationProfile} from '@/lib/service-ledger/application-profile';
import {installUnsavedChangesGuard} from '@/lib/browser/unsaved-changes';
type Snapshot={siteId:string;storeName:string;expiresAt:string;revision:number;email:string;draft:Record<string,string>};
const labels:Record<keyof ApplicationProfile,string>={kind:'契約者区分',legalName:'法人名',tradeName:'屋号（任意）',representative:'代表者氏名',applicant:'申込者氏名',address:'契約者住所',phone:'契約者電話番号',email:'認証済みメールアドレス',invoiceName:'請求書宛名',corporateNumber:'法人番号（任意・13桁）',storeName:'店舗名',storeAddress:'店舗住所',storePhone:'店舗電話番号',domain1:'希望.comドメイン 第1希望',domain2:'第2希望',domain3:'第3希望',domain4:'第4希望（任意）',domain5:'第5希望（任意）'};
const subscribeFragment=(notify:()=>void)=>{window.addEventListener('hashchange',notify);return()=>window.removeEventListener('hashchange',notify);};
const currentFragment=()=>window.location.hash;
const serverFragment=()=>'';
async function exchange(token:string,action:'read'|'save'|'validate',profile?:ApplicationProfile,revision?:number){
 const response=await fetch('/api/applications/resume',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action,...(profile?{draft:profile,revision}:{})}),signal:AbortSignal.timeout(15000)});
 const body=await response.json();return {response,body};
}
export function ServiceApplication(){
 const token=applicationToken(useSyncExternalStore(subscribeFragment,currentFragment,serverFragment));
 return token?<ApplicationForm key={token} token={token}/>:<main className="admin-root" style={{padding:24}}>有効な専用申込URLから開いてください。</main>;
}
function ApplicationForm({token}:{token:string}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[profile,setProfile]=useState<ApplicationProfile|null>(null),[message,setMessage]=useState('申込情報を確認しています。'),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[blocked,setBlocked]=useState(false),[loginRequired,setLoginRequired]=useState(false),[showPortalLink,setShowPortalLink]=useState(false);
 const flight=useRef(false),pending=useRef<ApplicationProfile|null>(null);
 useEffect(()=>installUnsavedChangesGuard(()=>dirty||flight.current),[dirty]);
 useEffect(()=>{let active=true;const value=token;
  if(!value)return;
  void exchange(value,'read').then(({response,body})=>{if(!active)return;if(!response.ok){setLoginRequired(response.status===401);setShowPortalLink(response.status===403);setMessage(body.error??'申込情報を取得できません。');return;}const s=body.data as Snapshot;const p=parseApplicationProfile(s.draft,s.email);setSnapshot(s);setProfile(p);setMessage('入力途中の情報は下書き保存できます。この段階では契約は成立しません。');}).catch(()=>{if(active)setMessage('接続できません。URLを保ったまま時間をおいて開き直してください。');});
  return()=>{active=false;};
 },[token]);
 async function save(complete:boolean){if(!token||!snapshot||!profile||flight.current||blocked)return;
  let submitted:ApplicationProfile;try{submitted=parseApplicationProfile(profile,snapshot.email,complete);}catch(error){setMessage(error instanceof Error?error.message:'入力内容を確認してください。');return;}
  flight.current=true;setBusy(true);pending.current=submitted;
  try{const {response,body}=await exchange(token,complete?'validate':'save',submitted,snapshot.revision);
   if(!response.ok){if(response.status===409||response.status>=500)setBlocked(true);setMessage(body.error??'保存結果を確認できません。入力は保持しています。');return;}
   const next=body.data as Snapshot,received=parseApplicationProfile(next.draft,next.email);
   if(JSON.stringify(received)!==JSON.stringify(submitted)||next.revision<=snapshot.revision)throw Error('APPLICATION_SAVE_UNKNOWN');
   setSnapshot(next);setProfile(received);setDirty(false);pending.current=null;
   setMessage(complete?'申込情報を保存しました。続いて契約条件を確認してください。':'サーバーに下書きを保存しました。契約は成立していません。');
  }catch{setBlocked(true);setMessage('保存結果が不明です。入力は保持しています。「保存結果を再確認」で照合し、自動再送はしないでください。');}
  finally{flight.current=false;setBusy(false);}
 }
 async function reconcile(){if(!token||flight.current||!pending.current)return;flight.current=true;setBusy(true);
  try{const {response,body}=await exchange(token,'read');if(!response.ok)throw Error();const next=body.data as Snapshot,p=parseApplicationProfile(next.draft,next.email);
   if(JSON.stringify(p)!==JSON.stringify(pending.current)){setMessage('保存済み内容と入力が異なります。入力を控え、この申込URLを開き直して最新情報を確認してください。上書き・再送は停止しています。');return;}
   setSnapshot(next);setProfile(p);setDirty(false);setBlocked(false);pending.current=null;setMessage('サーバーへの保存を確認しました。');
  }catch{setMessage('保存結果をまだ確認できません。入力を控え、自動再送せず時間をおいて確認してください。');}finally{flight.current=false;setBusy(false);}
 }
 return <main className="admin-root" style={{padding:24}}><section className="admin-card" style={{maxWidth:760,margin:'0 auto',padding:24}}>
  <h1>SAKUPAGE 専用申込</h1><p>Preview検証用です。この画面で実契約・実課金は発生しません。</p><p role="status" aria-live="polite">{token?message:'有効な専用申込URLから開いてください。'}</p>
  {loginRequired&&token&&<Link className="admin-btn admin-btn--primary" href={'/customer/login#application='+token}>認証済みの顧客アカウントでログイン</Link>}
  {showPortalLink&&<p>申込済みの場合は、<Link href="/customer">店舗管理から契約情報を確認</Link>できます。</p>}
  {snapshot&&profile&&<><h2>{snapshot.storeName}</h2><p>このURLの有効期限：{new Date(snapshot.expiresAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}（日本時間）</p>
  <form onSubmit={event=>{event.preventDefault();void save(false);}} style={{display:'grid',gap:16}}>
   <label>契約者区分<select className="admin-form-select" value={profile.kind} disabled={busy||blocked} onChange={e=>{setProfile({...profile,kind:e.target.value});setDirty(true);}}><option value="">選択してください</option><option value="sole">個人事業主</option><option value="corporation">法人</option></select></label>
   {APPLICATION_FIELDS.filter(k=>k!=='kind'&&(profile.kind==='corporation'||!['legalName','corporateNumber'].includes(k))).map(k=><label key={k} style={{display:'grid',gap:6}}>{labels[k]}<input className="admin-form-input" type={k==='email'?'email':'text'} maxLength={['address','storeAddress'].includes(k)?1000:254} value={profile[k]} disabled={busy||blocked||k==='email'} onChange={e=>{setProfile({...profile,[k]:e.target.value});setDirty(true);}}/></label>)}
   <div style={{display:'flex',gap:12,flexWrap:'wrap'}}><button className="admin-btn admin-btn--primary" type="submit" disabled={busy||blocked}>下書きを保存</button><button className="admin-btn" type="button" disabled={busy||blocked} onClick={()=>void save(true)}>申込情報を確認</button></div>
  </form><p>初期費用なし・初月日割りなし・最低利用期間6か月。料金は保存済みの申込情報に対する契約条件で確認できます。契約時はカード確認のみで即時決済しません。</p>
  <p>契約成立には規約同意・カード登録・有効性確認が必要です。</p>
  {!dirty&&!blocked&&!busy&&<ApplicationTermsReview key={snapshot.revision} token={token} revision={snapshot.revision} corporate={profile.kind==='corporation'}/>}
  {blocked&&<button className="admin-btn" type="button" disabled={busy} onClick={()=>void reconcile()}>保存結果を再確認</button>}</>}
 </section></main>;
}

