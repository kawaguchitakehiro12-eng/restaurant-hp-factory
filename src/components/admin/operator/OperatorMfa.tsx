'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {createBrowserSupabaseClient} from '@/lib/supabase/client';
import {resumableTotpFactors,type OperatorTotpFactor} from '@/lib/auth/operator-mfa-factor';
import {operatorMfaError} from '@/lib/auth/operator-mfa-error';
import {previewTotpRestartEnabled,restartPreviewPendingTotp} from '@/lib/auth/operator-mfa-preview-restart';
export function OperatorMfa({build='local',stayOnPage=false}:{build?:string;stayOnPage?:boolean}={}){
 const router=useRouter();
 const [factors,setFactors]=useState<OperatorTotpFactor[]>([]),[factor,setFactor]=useState('');
 const [qr,setQr]=useState(''),[code,setCode]=useState(''),[message,setMessage]=useState('登録状態を確認中です。');
 const [busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
 useEffect(()=>{let active=true;
  void createBrowserSupabaseClient().auth.mfa.listFactors().then(({data,error})=>{
   if(!active)return;
   if(error||!data){setMessage('登録状態を取得できません。ページを再読み込みしてください。認証設定は変更していません。');return;}
   const options=resumableTotpFactors(data.all);setFactors(options);setFactor(options.length===1?options[0].id:'');setLoaded(true);
   setMessage(options.length>1?'使用する認証アプリを選び、6桁コードを入力してください。':options.length===1?'認証アプリに表示されている最新の6桁コードを入力してください。QRの再登録は不要です。':'最初に認証アプリを登録してください。QRを読み取った後、この画面の6桁コード欄に入力してください。');
  }).catch(()=>{if(active)setMessage('認証サービスに接続できません。ページを再読み込みしてください。');});
  return()=>{active=false;};
 },[]);
 async function enroll(){
  if(!loaded||busy||factors.length)return;
  setBusy(true);
  try{const {data,error}=await createBrowserSupabaseClient().auth.mfa.enroll({factorType:'totp',friendlyName:'SAKUPAGE operator'});
   if(error||!data)throw Error();
   setFactors([{id:data.id,factor_type:'totp',status:'unverified',friendly_name:'SAKUPAGE operator'}]);setFactor(data.id);setQr(data.totp.qr_code);
   setMessage('QRを認証アプリで読み取り、その下の入力欄に最新の6桁コードを入力してください。');
  }catch{setMessage('登録を開始できません。既存の認証設定は削除・変更していません。ページを再読み込みして登録状態を確認してください。');}
  finally{setBusy(false);}
 }
 async function verify(){
  if(!factor||!/^\d{6}$/.test(code)||busy)return;
  setBusy(true);
  try{const client=createBrowserSupabaseClient();
   const current=await client.auth.mfa.listFactors();
   if(current.error)throw current.error;
   if(!current.data?.all.some(f=>f.id===factor&&f.factor_type==='totp'))throw {code:'mfa_factor_not_found'};
   const {error}=await client.auth.mfa.challengeAndVerify({factorId:factor,code});
   if(error)throw error;
   setQr('');setCode('');
   if(stayOnPage){setMessage('二要素再認証が完了しました。');router.refresh();}
   else{setMessage('認証しました。運営管理画面へ移動します。');router.replace('/admin');router.refresh();}
  }catch(error){setMessage(operatorMfaError(error));setCode('');}
  finally{setBusy(false);}
 }
 async function restart(){
  if(!loaded||busy||!factor)return;
  setBusy(true);setCode('');
  try{const data=await restartPreviewPendingTotp(createBrowserSupabaseClient(),factor);
   setFactors([{id:data.id,factor_type:'totp',status:'unverified',friendly_name:'SAKUPAGE operator'}]);setFactor(data.id);setQr(data.totp.qr_code);
   setMessage('新しいQRを発行しました。このQRを認証アプリで読み取り、下の枠へ最新の6桁コードを入力してください。古い登録のコードは使えません。');
  }catch{setQr('');setMessage('再発行を完了できません。確認済みの認証は変更しません。連続操作せず、ページを再読み込みして現在の登録状態を確認してください。（MFA_RESTART_INCOMPLETE）');}
  finally{setBusy(false);}
 }
 return <section className="admin-card" style={{maxWidth:600,padding:24}}>
  <h1>運営者の二要素認証</h1><p style={{fontSize:12,color:'#475569'}}>認証画面 MFA-4 · Build {build}</p><p role="status" aria-live="polite">{message}</p>
  {loaded&&factors.length===0&&<button type="button" className="admin-btn admin-btn--primary" disabled={busy} onClick={()=>void enroll()}>認証アプリを登録</button>}
  {previewTotpRestartEnabled()&&loaded&&factors.length===1&&factors[0].status==='unverified'&&!qr&&<div style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16,marginTop:16}}><p>認証アプリの登録を削除し、元のQRも残っていない場合だけ使用してください。Preview専用テスト運営者の未確認登録だけを作り直します。</p><button type="button" className="admin-btn" disabled={busy} onClick={()=>void restart()} style={{border:'2px solid #475569',padding:'12px 16px'}}>QRを再発行する</button></div>}
  {qr&&<img src={qr} width={220} height={220} alt="ご本人の認証アプリ登録用QRコード" style={{display:'block',maxWidth:'100%',margin:'16px 0'}}/>}
  <form onSubmit={e=>{e.preventDefault();void verify();}} style={{display:'grid',gap:12,marginTop:20}}>
   {factors.length>1&&<label htmlFor="operator-totp-factor">使用する認証アプリ<select id="operator-totp-factor" className="admin-form-select" value={factor} onChange={e=>{setFactor(e.target.value);setCode('');}} disabled={busy}><option value="">選択してください</option>{factors.map((f,i)=><option key={f.id} value={f.id}>{f.friendly_name||'認証アプリ'} {i+1}</option>)}</select></label>}
   <label htmlFor="operator-totp-code" style={{display:'grid',gap:8}}>認証アプリの6桁コード
    <input id="operator-totp-code" name="totp-code" type="text" className="admin-form-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="例：123456" value={code} disabled={!loaded||!factor||busy} aria-describedby="operator-totp-help" style={{display:'block',fontSize:24,minHeight:56,letterSpacing:6,border:'2px solid #475569',borderRadius:8,backgroundColor:'#ffffff',color:'#111827',width:'100%',maxWidth:340,padding:'12px 14px',boxSizing:'border-box',fontFamily:'ui-monospace, monospace'}} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/>
   </label>
   <p id="operator-totp-help" style={{margin:0}}>スマートフォンの認証アプリに表示される数字を、この欄へ入力してください。コードはチャットに送らないでください。</p>
   <button type="submit" className="admin-btn admin-btn--primary" disabled={!loaded||!factor||busy||code.length!==6}>{busy?'確認中…':'認証する'}</button>
  </form>
  <p>既存の認証設定を自動削除・再登録することはありません。復旧方法の実検証が終わるまで、二要素認証の導入全体は完了扱いにしません。</p>
 </section>;
}
