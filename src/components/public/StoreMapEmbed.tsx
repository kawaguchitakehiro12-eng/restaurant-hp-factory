"use client";
import {useEffect,useState} from 'react';
import {isTrustedMapUrl} from '@/lib/stores/map-display';
export function StoreMapEmbed({url,title}:{url:string;title:string}){
 if(!url)return null;
 if(!isTrustedMapUrl(url))return <p role="alert">地図のURLを確認してください。</p>;
 return <MapFrame key={url} url={url} title={title}/>;
}
/** Loading is observed separately from cross-origin rendering, which cannot be proved by onLoad. */
function MapFrame({url,title}:{url:string;title:string}){
 const [attempt,setAttempt]=useState(0),[status,setStatus]=useState<'loading'|'received'|'slow'|'failed'>('loading');
 useEffect(()=>{if(status!=='loading')return;const timer=setTimeout(()=>setStatus('slow'),15000);return()=>clearTimeout(timer);},[status,attempt]);
 const message=status==='failed'?'地図を読み込めませんでした。':status==='slow'?'地図がまだ表示されない場合は、Googleマップでもご確認ください。':status==='loading'?'地図が表示されるまで時間がかかる場合があります。':'地図が表示されない場合は、Googleマップでご確認ください。';
 return <div className="store-map-embed">
  <iframe key={attempt} src={url} title={title} loading="eager" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen onLoad={()=>setStatus('received')} onError={()=>setStatus('failed')} style={{position:'static',display:'block',width:'100%',height:'clamp(260px,45vw,440px)',border:0,filter:'none',opacity:1,background:'#fff'}}/>
  <div style={{padding:'1rem',background:'#faf8f3',color:'#302b26',lineHeight:1.7}}>
   <p role="status">{message}</p>
   <a href={url} target="_blank" rel="noopener noreferrer" style={{textDecoration:'underline'}}>Googleマップで開く</a>{' ／ '}
   <button type="button" onClick={()=>{setStatus('loading');setAttempt(n=>n+1)}} style={{textDecoration:'underline'}}>地図を再読み込み</button>
  </div>
 </div>;
}
