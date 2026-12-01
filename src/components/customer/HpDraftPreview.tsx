'use client';
import {useState,useRef,useEffect} from 'react';
import {createPortal} from 'react-dom';
import type {DemoSiteContent} from '@/types/demo-content';
import type {ContractTemplateId} from '@/types/demo';
import dynamic from 'next/dynamic';
const Canvas=dynamic(()=>import('./HpDraftPreviewCanvas'),{ssr:false,loading:()=> <p role="status">プレビューを準備しています…</p>});
/** In-memory draft only. No URL publication, database mutation or browser storage. */
export function HpDraftPreview({content,name,templateId}:{content:DemoSiteContent;name:string;templateId:ContractTemplateId}){
 const[open,setOpen]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal()},[open]);
 return <><button type="button" className="admin-btn admin-btn--secondary" onClick={()=>setOpen(true)}>未保存の掲載状態を確認</button>{open&&createPortal(<dialog ref={dialog} onCancel={()=>setOpen(false)} aria-label="未保存プレビュー" style={{position:'fixed',inset:0,zIndex:9999,background:'white',overflow:'auto',width:'100vw',height:'100dvh',maxWidth:'100vw',maxHeight:'100dvh',margin:0,border:0,padding:0}}><div style={{position:'sticky',top:0,zIndex:100,padding:12,background:'#fff',color:'#222'}}><strong>未保存プレビュー（外部には反映されません）</strong><button type="button" autoFocus onClick={()=>setOpen(false)}>閉じる</button></div><Canvas content={content} name={name} templateId={templateId}/></dialog>,document.body)}</>;
}
