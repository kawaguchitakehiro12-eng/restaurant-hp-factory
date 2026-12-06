'use client';
import {useEffect,useRef,useState} from 'react';
type RecordRow={id:string;kind:string;number:string;created_at:string;sha256:string};type Cursor={before:string;id:string};
const titles:Record<string,string>={contract_confirmation:'契約確認書',invoice:'請求書',receipt:'領収書',refund:'返金明細書',credit_note:'請求訂正書',invoice_cancellation:'請求取消書'};
function page(value:unknown):{documents:RecordRow[];next:Cursor|null;originals:boolean}{const root=value as {originals?:boolean;data?:{documents?:unknown;next?:Cursor|null}};if(!root?.data||!Array.isArray(root.data.documents))throw Error('DOCUMENT_PAGE_INVALID');const rows=root.data.documents as RecordRow[];if(rows.length>50||rows.some(r=>!r||typeof r.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.id)||!titles[r.kind]||typeof r.number!=='string'||!Number.isFinite(Date.parse(r.created_at))||!/^[a-f0-9]{64}$/.test(r.sha256)))throw Error('DOCUMENT_PAGE_INVALID');const next=root.data.next??null;if(next&&(!Number.isFinite(Date.parse(next.before))||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(next.id)))throw Error('DOCUMENT_PAGE_INVALID');return{documents:rows,next,originals:root.originals===true};}
export function LedgerDocuments({siteId}:{siteId:string}){
 const [rows,setRows]=useState<RecordRow[]>([]),[next,setNext]=useState<Cursor|null>(null),[busy,setBusy]=useState(false),[originals,setOriginals]=useState(false),[message,setMessage]=useState('読み込み中…');const lock=useRef(false),endpoint='/api/service-ledger/'+encodeURIComponent(siteId)+'/documents';
 useEffect(()=>{const abort=new AbortController();void fetch(endpoint,{cache:'no-store',credentials:'same-origin',signal:abort.signal}).then(async r=>{if(!r.ok)throw Error();const p=page(await r.json());if(!abort.signal.aborted){setRows(p.documents);setNext(p.next);setOriginals(p.originals);setMessage('');}}).catch(()=>{if(!abort.signal.aborted)setMessage('証憑一覧を取得できません。時間をおいて再取得してください。');});return()=>abort.abort();},[endpoint]);
 async function more(reset=false){if(lock.current)return;lock.current=true;setBusy(true);try{const search=!reset&&next?'?before='+encodeURIComponent(next.before)+'&id='+encodeURIComponent(next.id):'',r=await fetch(endpoint+search,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error();const p=page(await r.json());setRows(old=>reset?p.documents:[...old,...p.documents.filter(r=>!old.some(o=>o.id===r.id))]);setNext(p.next);setOriginals(p.originals);setMessage('');}catch{setMessage('証憑一覧を取得できません。表示済みの記録は保持しています。');}finally{lock.current=false;setBusy(false);}}
 async function download(id:string){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   const url=endpoint+'/'+encodeURIComponent(id);
   const options={cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(40000)} as const;
   let response=await fetch(url,options);
   if(response.status===409)response=await fetch(url,{...options,method:'POST'});
   if(!response.ok||response.headers.get('content-type')!=='application/pdf')throw Error();
   const objectUrl=URL.createObjectURL(await response.blob());
   const link=document.createElement('a');
   link.href=objectUrl;link.download='sakupage-'+id+'.pdf';link.click();
   window.setTimeout(()=>URL.revokeObjectURL(objectUrl),10000);
  }catch{setMessage('原本を取得できません。時間をおいて再確認してください。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="admin-card"><h2>契約・請求・返金の証憑</h2><p>PreviewのPDFは検証用です。契約終了後もご自身の証憑をダウンロードできます。</p>{message&&<p role="status">{message}</p>}<button className="admin-btn" disabled={busy} onClick={()=>void more(true)}>最新の一覧を取得</button>{!rows.length&&!message&&<p>発行済みの証憑はありません。</p>}<div className="customer-table-scroll"><table><thead><tr><th>種類</th><th>発行番号</th><th>発行日時（日本時間）</th><th>PDF</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{titles[r.kind]}</td><td>{r.number}</td><td>{new Date(r.created_at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}</td><td>{originals?<button className="admin-btn" disabled={busy} onClick={()=>void download(r.id)}>原本PDFをダウンロード</button>:<a href={endpoint+'/'+encodeURIComponent(r.id)} target="_blank" rel="noopener noreferrer">検証用PDFをダウンロード</a>}</td></tr>)}</tbody></table></div>{next&&<button className="admin-btn" disabled={busy} onClick={()=>void more()}>過去の証憑をさらに表示</button>}</section>;
}
