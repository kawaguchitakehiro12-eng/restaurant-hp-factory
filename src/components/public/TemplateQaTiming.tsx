'use client';

import {useCallback,useEffect,useRef,useState} from 'react';

function milliseconds(value:number|null){
 return value===null?'未取得':Math.round(value)+' ms';
}

export function TemplateQaTiming({src,width}:{src:string;width:number}){
 const frame=useRef<HTMLIFrameElement>(null);
 const observer=useRef<PerformanceObserver|null>(null);
 const [ttfb,setTtfb]=useState<number|null>(null);
 const [lcp,setLcp]=useState<number|null>(null);
 const [supported,setSupported]=useState<boolean|null>(null);


 const readFrame=useCallback(()=>{
  observer.current?.disconnect();
  observer.current=null;
  setTtfb(null);
  setLcp(null);
  setSupported(null);
  try{
   const viewport=frame.current?.contentWindow as (Window & typeof globalThis)|null;
   if(!viewport||viewport.location.pathname!==new URL(src,window.location.href).pathname){
    setSupported(false);
    return;
   }
   const navigation=viewport.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
   if(navigation&&navigation.responseStart>0)setTtfb(navigation.responseStart-navigation.startTime);
   const Observer=viewport.PerformanceObserver;
   if(!Observer?.supportedEntryTypes.includes('largest-contentful-paint')){
    setSupported(false);
    return;
   }
   setSupported(true);
   observer.current=new Observer(list=>{
    const entries=list.getEntries();
    const latest=entries.at(-1);
    if(latest)setLcp(latest.startTime);
   });
   observer.current.observe({type:'largest-contentful-paint',buffered:true});
  }catch{
   setSupported(false);
  }
 },[src]);

 useEffect(()=>{
  const current=frame.current;
  if(current?.contentDocument?.readyState==='complete' && current.contentDocument.URL!=='about:blank'){
   const tick=requestAnimationFrame(readFrame);
   return ()=>{cancelAnimationFrame(tick);observer.current?.disconnect();};
  }
  return ()=>observer.current?.disconnect();
 },[readFrame]);

 return <>
  <p>QA枠内の計測。TTFB: {milliseconds(ttfb)} ／ LCP: {supported===false?'取得不可':milliseconds(lcp)}</p>
  <p>枠内を操作する前に記録してください。公開URLの実測とは別に扱います。</p>
  <div style={{overflowX:'auto'}}><iframe ref={frame} onLoad={readFrame} title={width+'px実viewport'}
   src={src} width={width} height={900} style={{width,minWidth:width,border:0,background:'white'}}/></div>
 </>;
}
