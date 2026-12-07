'use client';
import {createContext,useContext,useRef,useState,useEffect,type ReactNode} from 'react';
import {browserApiFetch} from '@/lib/browser/api-fetch';
import {prepareEditorImageUpload,type EditorCrop} from '@/lib/images/prepare-editor-image-upload';
import {readLogoFile} from '@/lib/images/read-logo-file';
import {readImageFileAsDataUrl} from '@/lib/images/read-image-file';
import {isMediaDisplayUrl} from '@/lib/media/reference';
type Upload={upload:(file:File,logo?:boolean,crop?:EditorCrop)=>Promise<string>;preview:(value:string,thumbnail?:boolean)=>string;library?:readonly string[]};
const Context=createContext<Upload|null>(null);
export function useMediaUpload(){return useContext(Context);}
export function MediaUploadContext({slug,children,endpoint}:{slug:string;children:ReactNode;endpoint?:string}){
 const previews=useRef(new Map<string,string>());
 const libraryRevision=useRef(0);
 const [remote,setRemote]=useState<Record<string,string>>({}),path=endpoint??`/api/customer/sites/${encodeURIComponent(slug)}/images`;
 const [library,setLibrary]=useState<string[]>([]);
 const isolated=process.env.NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED==="isolated-preview"&&slug==="synthetic-hp-customer-qa-20261206";
 const enabled=process.env.NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED==="development"||isolated;
 useEffect(()=>{
  if(!enabled)return;
  let active=true;
  async function refresh(){
   const revision=libraryRevision.current;
   try{
    const response=await browserApiFetch(path,{cache:'no-store'});
    if(!response.ok)throw Error();
    const body=await response.json() as {previews?:Record<string,unknown>;library?:unknown};
    const accepted=Object.fromEntries(Object.entries(body.previews??{}).filter((entry):entry is [string,string]=>{
     const value=entry[1],prefix=path+'?asset=';
     return typeof value==='string'&&(isMediaDisplayUrl(value)||isolated&&value.startsWith(prefix)&&/^[a-z0-9-]{36}$/.test(value.slice(prefix.length)));
    }));
    if(!active||revision!==libraryRevision.current)return;
    setRemote(accepted);
    setLibrary(isolated&&Array.isArray(body.library)?
     [...new Set(body.library.filter((url):url is string=>typeof url==='string'&&Object.hasOwn(accepted,url)))]:[]);
   }catch{
    if(active&&revision===libraryRevision.current){setRemote({});setLibrary([]);}
   }
  }
  void refresh();
  const timer=setInterval(()=>void refresh(),120000);
  return()=>{active=false;clearInterval(timer);};
 },[path,enabled,isolated]);
 if(!enabled)return children;
 const value:Upload={library:isolated?library:undefined,async upload(file,logo=false,crop){
 if(isolated){
  const prepared=await prepareEditorImageUpload(file,logo,undefined,crop);
  const r=await browserApiFetch(path+(logo?'?logo=1':''),{method:'POST',headers:{'Content-Type':prepared.type},body:prepared.body});
  if(!r.ok)throw Error('画像を保存できませんでした。元画像を保持してください。');
  const body=await r.json() as {url?:unknown;asset?:{id?:unknown}};
  if(typeof body.url!=='string'||typeof body.asset?.id!=='string')throw Error('保存結果を確認してください。');
  libraryRevision.current++;
  previews.current.set(body.url,path+'?asset='+encodeURIComponent(body.asset.id));
  const url=body.url;setLibrary(previous=>previous.includes(url)?previous:[...previous,url]);
  return body.url;
 }
 const data=logo?await readLogoFile(file):await readImageFileAsDataUrl(file);const match=/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(data);if(!match)throw Error('画像形式を確認してください。');const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));const r=await browserApiFetch(`${path}${logo?'?logo=1':''}`,{method:'POST',headers:{'Content-Type':match[1]},body:bytes});if(!r.ok)throw Error('画像を保存できません。元画像を保持してください。');const body=await r.json() as {url?:unknown};if(typeof body.url!=='string')throw Error('画像保存状態を確認してください。');previews.current.set(body.url,data);while(previews.current.size>12||[...previews.current.values()].reduce((n,v)=>n+v.length,0)>8000000){const first=previews.current.keys().next().value;if(first===undefined)break;previews.current.delete(first);}return body.url;},preview(url,thumbnail){
  const display=previews.current.get(url)??remote[url]??url;
  return isolated&&thumbnail&&display.startsWith(path+'?asset=')?display+'&size=thumb':display;
 }};
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
