"use client";
import {useState} from 'react';

/** An iframe load event cannot prove a cross-origin map rendered. Keep an external fallback. */
export function StoreMapEmbed({url,title}:{url:string;title:string}){
 const [attempt,setAttempt]=useState(0),[failed,setFailed]=useState(false);
 if(!url)return null;
 let safe=false;try{const u=new URL(url);safe=u.protocol==='https:'&&['www.google.com','maps.google.com','www.google.co.jp'].includes(u.hostname)&&u.pathname.startsWith('/maps');}catch{}
 if(!safe)return <p role="alert">地図のURLを確認してください。</p>;
 return <div className="store-map-embed">
  <iframe key={attempt} src={url} title={title} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen onError={()=>setFailed(true)} style={{position:'static',display:'block',width:'100%',height:'clamp(260px,45vw,440px)',border:0,filter:'none',opacity:1,background:'#fff'}}/>
  <div style={{padding:'1rem',background:'#faf8f3',color:'#302b26',lineHeight:1.7}}>
   <p>{failed?'地図を表示できませんでした。':'地図が表示されない場合は、Googleマップでご確認ください。'}</p>
   <a href={url} target="_blank" rel="noopener noreferrer" style={{textDecoration:'underline'}}>Googleマップで開く</a>{' ／ '}
   <button type="button" onClick={()=>{setFailed(false);setAttempt(n=>n+1)}} style={{textDecoration:'underline'}}>地図を再読み込み</button>
  </div>
 </div>;
}
