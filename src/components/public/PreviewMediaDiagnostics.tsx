"use client";
import {useEffect,useRef,useState} from 'react';
import {StoreMapEmbed} from './StoreMapEmbed';
import {mapLocationHint} from '@/lib/stores/map-display';

function Probe({src,label}:{src:string;label:string}){
 const [state,setState]=useState('読込待ち');
 const image=useRef<HTMLImageElement>(null);
 useEffect(()=>{const el=image.current;if(el?.complete)setState(el.naturalWidth>0?`読込成功：${el.naturalWidth} × ${el.naturalHeight}px`:'読込エラー：元画像またはブラウザ制約を確認してください。');},[src]);
 return <section style={{marginBlock:24}}><h2>{label}</h2><p role="status">{state}</p><p>{src.startsWith('data:')?'DB内の登録済みインライン画像':'登録済みURL画像'}・テンプレートのフィルター／アニメーションなし</p>
 {/* eslint-disable-next-line @next/next/no-img-element */}
 <img ref={image} src={src} alt={label} loading="eager" onLoad={e=>setState(`読込成功：${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}px`)} onError={()=>setState('読込エラー：元画像またはブラウザ制約を確認してください。')} style={{position:'static',display:'block',width:'100%',height:'auto',maxHeight:600,objectFit:'contain',filter:'none',opacity:1,background:'#eee'}}/>
 </section>;
}
/** Used only behind the Preview/operator authorization gate. Never edits URLs or content. */
export function PreviewMediaDiagnostics({photos,mapUrl,registeredAddress}:{photos:{src:string;label:string}[];mapUrl:string;registeredAddress?:string}){
 return <main style={{padding:20,maxWidth:1000,margin:'auto',background:'white',color:'#222'}}><h1>登録済み検証データ・写真／地図診断</h1><p>読み取り専用です。ここで写真が表示され、テンプレートだけで黒くなる場合は表示処理の問題を切り分けられます。画像本体は変更しません。</p>{photos.map((p,i)=><Probe key={p.src+String(i)} {...p}/>)}{mapUrl&&<><h2>登録済みGoogleマップ</h2><p>登録住所：{registeredAddress || "未登録"}</p><p>地図URLの検索指定：{mapLocationHint(mapUrl)}</p><p>地域名だけの検索指定では店舗位置の正確性を保証できません。登録URLの地点と住所を照合してください。URLは自動補正していません。</p><p>読込イベントだけでは地図の描画成功を保証できません。アプリ内ブラウザと通常ブラウザで比較してください。</p><StoreMapEmbed url={mapUrl} title="登録済み検証店舗の地図"/></>}</main>;
}
