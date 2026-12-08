"use client";
import {galleryInDisplayOrder,moveGalleryPhoto,PRODUCT_GALLERY_LIMIT} from '@/lib/stores/gallery-order';
import {syncProductSlots} from '@/lib/stores/hp-product';

import {HpDraftPreview} from './HpDraftPreview';
import {HpProductEditor} from './HpProductEditor';
import {ConfirmDeleteButton} from "@/components/ui/ConfirmDeleteButton";

import {SaveResultUnknownError} from "@/lib/browser/api-fetch";
import {saveCustomerContent,confirmCustomerSave,CustomerSaveRejected} from "@/lib/customer/save-client";
import {useEffect,useRef,useState} from "react";
import {installUnsavedChangesGuard} from "@/lib/browser/unsaved-changes";

import {MediaUploadContext} from './MediaUploadContext';
import {LogoUpload} from '@/components/customer/LogoUpload';
import {ImageUploadField} from "@/components/admin/ImageUploadField";


import {parseCustomerSaveResponse} from "@/lib/customer/save-response";
import {parseCustomerContent} from "@/lib/customer/validation";
import type {CustomerContent,CustomerSite} from "@/types/customer-site";
import type {DemoBasicInfo} from "@/types/demo-content";

const fields:[keyof Omit<DemoBasicInfo,"subCopyLines">,string][]=[
 ["nameEn","店舗名（英字）"],["catchCopy","キャッチコピー"],["subCopy","サブコピー"],["concept","コンセプト"],
 ["postalCode","郵便番号（任意）"],["address","住所"],["phone","電話番号"],["businessHours","営業時間"],["weekdayHours","平日の営業時間"],["weekendHours","土日祝の営業時間"],
 ["closedDays","定休日"],["access","アクセス"],["mapEmbedUrl","Googleマップ埋め込みURL"],["instagramUrl","Instagram URL"],["reservationUrl","予約URL"]
];
const tabs=[['basic','店舗情報'],['menus','メニュー'],['photos','写真'],['topics','お知らせ']] as const;
type Tab=typeof tabs[number][0];
export function CustomerSiteEditor({initial,initialTab='basic',persist,publicationPath,versionedProductEditor=false}:{initial:CustomerSite;initialTab?:Tab;publicationPath?:string;versionedProductEditor?:boolean;persist?:(content:CustomerContent,revision:string|null)=>Promise<CustomerSite>}) {
 const [site,setSite]=useState(initial),[draft,setDraft]=useState<CustomerContent>(initial.content),[tab,setTab]=useState<Tab>(initialTab);
 const [dirty,setDirty]=useState(false),[saving,setSaving]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[conflict,setConflict]=useState(false),[expired,setExpired]=useState(false),[accessBlocked,setAccessBlocked]=useState(false);
 const [unknown,setUnknown]=useState(false);
 const [pendingLink,setPendingLink]=useState<{href:string;imageBusy:boolean}|null>(null);
 const uncertain=useRef<{site:CustomerSite;content:CustomerContent}|null>(null);
 const discarding=useRef(false),inFlight=useRef(false),editorRef=useRef<HTMLFieldSetElement>(null);
 useEffect(()=>installUnsavedChangesGuard(()=>!discarding.current&&(dirty||saving||unknown||
  Boolean(editorRef.current?.querySelector('[aria-busy="true"]'))),href=>setPendingLink({href,
   imageBusy:Boolean(editorRef.current?.querySelector('[aria-busy="true"]')),
  })),[dirty,saving,unknown]);
 function edit(next:CustomerContent){setDraft(syncProductSlots(draft,next));setDirty(true);setMessage('');setError('');}
 function basic(key:keyof DemoBasicInfo,value:string|string[]){edit({...draft,basicInfo:{...draft.basicInfo,[key]:value}});}
 async function save() {
  if(editorRef.current?.querySelector('[aria-busy="true"]')){setError("画像を処理しています。完了してから保存してください。");return;}
  if(inFlight.current||uncertain.current||!dirty||conflict||accessBlocked)return;inFlight.current=true;setSaving(true);setError('');setMessage('');
  try {
   const content=parseCustomerContent(draft);
   if(persist){const updated=parseCustomerSaveResponse(await persist(content,site.revision),site);setSite(updated);setDraft(updated.content);setDirty(false);setMessage('サーバーに保存しました。');return;}
   const updated=await saveCustomerContent(site,content);setSite(updated);setDraft(updated.content);setDirty(false);setMessage(updated.publishStatus==='published'?'下書きを保存しました。公開中のHPを更新するには、公開設定から更新してください。':'下書きを保存しました。');
  }catch(error){if(error instanceof SaveResultUnknownError){uncertain.current={site,content:parseCustomerContent(draft)};setUnknown(true);}if(error instanceof CustomerSaveRejected){if(error.status===401)setExpired(true);if(error.status===403||error.status===404)setAccessBlocked(true);if(error.status===409)setConflict(true);}setError(error instanceof Error?error.message:'保存できませんでした。時間をおいて再度お試しください。');}finally{inFlight.current=false;setSaving(false);}
 }
 async function recheck(){const attempt=uncertain.current;if(!attempt||inFlight.current)return;inFlight.current=true;setSaving(true);try{const saved=await confirmCustomerSave(attempt.site,attempt.content);setSite(saved);if(JSON.stringify(draft)===JSON.stringify(attempt.content)){setDraft(saved.content);setDirty(false);}uncertain.current=null;setUnknown(false);setError('');setMessage('保存済み内容を確認しました。');}catch{setError('保存結果を確認できません。入力を保持しています。再保存せず、再確認してください。');}finally{inFlight.current=false;setSaving(false);}}
 const orderedGallery=galleryInDisplayOrder(draft.photos.gallery);
 function moveGallery(index:number,direction:-1|1){
  edit({...draft,photos:{...draft.photos,gallery:moveGalleryPhoto(orderedGallery,index,direction)}});
 }
 const library=[...Object.entries(draft.photos).filter(([key,value])=>key!=='gallery'&&typeof value==='string'&&['hero','interior','food','exterior','logo'].includes(key)).map(([id,url])=>({id,url:String(url),alt:id})),...draft.photos.gallery.map(p=>({id:p.id,url:p.url,alt:p.alt})),...draft.menus.map(m=>({id:'menu-'+m.id,url:m.imageUrl,alt:m.name}))].filter(p=>p.url);
 function newId(){return crypto.randomUUID();}
 return <MediaUploadContext slug={site.slug}>

  <div className="customer-title"><div><h1>{site.name}</h1><p className="customer-muted">店舗名・契約の変更は運営へご連絡ください。</p></div><a className="admin-btn admin-btn--secondary" href={`/customer/sites/${encodeURIComponent(site.slug)}/preview`} target="_blank" rel="noopener noreferrer">保存済みのサイトを確認</a></div>
  <p className="customer-notice">① 編集する項目を選ぶ → ② 内容を変更 → ③「変更を保存」→ ④「サイトを確認」で保存済み内容を確認できます。</p>
  {publicationPath&&<p><a href={publicationPath}>仮URLでの公開設定へ</a></p>}
  <nav className="customer-tabs" aria-label="編集する内容">{tabs.map(([key,label])=><button key={key} className={tab===key?'active':''} onClick={()=>{if(editorRef.current?.querySelector('[aria-busy="true"]')){setError('画像を処理しています。完了してから編集項目を切り替えてください。');return;}setTab(key);}} aria-current={tab===key?'page':undefined}>{label}</button>)}</nav>
  {error&&<div className="customer-notice customer-error" role="alert"><p>{error}</p>{expired&&<a href="/customer/login" target="_blank" rel="noopener noreferrer">別タブでログイン</a>}{accessBlocked&&<a href="/customer" target="_blank" rel="noopener noreferrer">別タブで利用可能な店舗を確認</a>}{conflict&&<button className="admin-btn admin-btn--secondary" onClick={()=>{if(window.confirm('未保存の変更を破棄して最新情報を読み込みますか？')){discarding.current=true;window.location.reload();}}}>最新情報を読み込む</button>}</div>}
  {unknown&&<div className="customer-notice" role="status">保存結果が不明です。入力を保持しています。<button type="button" className="admin-btn admin-btn--secondary" disabled={saving} onClick={()=>void recheck()}>保存結果を再確認（読み取りのみ）</button></div>}
  {message&&<div className="customer-notice" role="status">{message}</div>}
  {pendingLink&&<div className="customer-notice" role="alert">
   <p>{pendingLink.imageBusy?'画像の処理が終わるまで、この画面でお待ちください。':saving||unknown?'保存結果を確認してから移動してください。':'移動すると未保存の変更が失われます。'}</p>
   <button type="button" className="admin-btn admin-btn--secondary" onClick={()=>setPendingLink(null)}>編集を続ける</button>
   {!saving&&!unknown&&!pendingLink.imageBusy&&<button type="button" className="admin-btn admin-btn--secondary" onClick={()=>{
    if(editorRef.current?.querySelector('[aria-busy="true"]')){setPendingLink({...pendingLink,imageBusy:true});return;}
    discarding.current=true;
    window.location.assign(pendingLink.href);
   }}>変更を破棄して移動</button>}
  </div>}
  <fieldset ref={editorRef} className="customer-editor" disabled={saving} aria-busy={saving}>
  {(versionedProductEditor||process.env.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED==='true')&&<><HpProductEditor content={draft} onChange={edit} templateId={site.templateId}/>{site.templateId&&<HpDraftPreview content={draft} name={site.name} templateId={site.templateId}/>}</>}
  {tab==='basic'&&<section className="admin-card"><h2>店舗基本情報</h2><LogoUpload value={draft.photos.logo??""} onChange={logo=>edit({...draft,photos:{...draft.photos,logo}})}/><div className="customer-form-grid">{fields.map(([key,label])=><label key={key} className="admin-form-label">{label}<textarea rows={['concept','subCopy'].includes(key)?3:1} className="admin-form-input" value={draft.basicInfo[key]} maxLength={['mapEmbedUrl','instagramUrl','reservationUrl'].includes(key)?2048:4000} onChange={e=>basic(key,e.target.value)}/></label>)}<label className="admin-form-label">サブコピーの改行表示（1行ずつ）<textarea className="admin-form-input" rows={3} value={draft.basicInfo.subCopyLines.join('\n')} onChange={e=>basic('subCopyLines',e.target.value.split('\n'))}/></label></div></section>}
  {tab==='menus'&&<section className="admin-card"><h2>メニュー</h2><p>非表示の項目はサイトに掲載されません。</p>{draft.menus.length===0&&<p>まだ登録されていません。メニューを追加してください。</p>}{draft.menus.map((item,index)=><div key={item.id} className="customer-item"><div className="customer-form-grid">{([['name','メニュー名'],['price','価格'],['description','説明']] as const).map(([key,label])=><label key={key}>{label}<input className="admin-form-input" value={item[key]} onChange={e=>edit({...draft,menus:draft.menus.map(x=>x.id===item.id?{...x,[key]:e.target.value}:x)})}/></label>)}</div><ImageUploadField library={library} label="メニュー写真" value={item.imageUrl} onChange={imageUrl=>edit({...draft,menus:draft.menus.map(x=>x.id===item.id?{...x,imageUrl}:x)})}/><div className="customer-item-actions"><label><input type="checkbox" checked={item.visible} onChange={e=>edit({...draft,menus:draft.menus.map(x=>x.id===item.id?{...x,visible:e.target.checked}:x)})}/> 表示する</label><button type="button" className="admin-btn admin-btn--ghost" disabled={index===0} onClick={()=>{const menus=[...draft.menus];[menus[index-1],menus[index]]=[menus[index],menus[index-1]];edit({...draft,menus:menus.map((x,i)=>({...x,sortOrder:i}))});}}>上へ</button><ConfirmDeleteButton onConfirm={()=>edit({...draft,menus:draft.menus.filter(x=>x.id!==item.id)})}>削除</ConfirmDeleteButton></div></div>)}<button type="button" className="admin-btn admin-btn--secondary" disabled={draft.menus.length>=200} onClick={()=>edit({...draft,menus:[...draft.menus,{id:newId(),name:'',price:'',description:'',imageUrl:'',visible:true,sortOrder:draft.menus.length}]})}>＋ メニューを追加</button></section>}
  {tab==='photos'&&<section className="admin-card"><h2>店舗の写真</h2><div className="customer-form-grid">{([['hero','メイン写真'],['interior','店内'],['food','料理'],['exterior','外観']] as const).map(([key,label])=><ImageUploadField library={library} key={key} label={label} value={draft.photos[key]} onChange={url=>edit({...draft,photos:{...draft.photos,[key]:url}})}/>)}</div><h3>ギャラリー</h3>{orderedGallery.map((photo,index)=><div className="customer-item" key={photo.id}><ImageUploadField library={library} label="ギャラリー写真" value={photo.url} onChange={url=>edit({...draft,photos:{...draft.photos,gallery:draft.photos.gallery.map(x=>x.id===photo.id?{...x,url}:x)}})}/><label>写真の説明<input className="admin-form-input" value={photo.caption} onChange={e=>edit({...draft,photos:{...draft.photos,gallery:draft.photos.gallery.map(x=>x.id===photo.id?{...x,caption:e.target.value,alt:e.target.value}:x)}})}/></label><button type="button" disabled={index===0} onClick={()=>moveGallery(index,-1)}>写真を上へ</button><button type="button" disabled={index===orderedGallery.length-1} onClick={()=>moveGallery(index,1)}>写真を下へ</button><ConfirmDeleteButton onConfirm={()=>edit({...draft,photos:{...draft.photos,gallery:draft.photos.gallery.filter(x=>x.id!==photo.id)}})}>削除</ConfirmDeleteButton></div>)}<button type="button" className="admin-btn admin-btn--secondary" disabled={draft.photos.gallery.length>=(draft.product?PRODUCT_GALLERY_LIMIT:40)} onClick={()=>edit({...draft,photos:{...draft.photos,gallery:[...orderedGallery.map((photo,sortOrder)=>({...photo,sortOrder})),{id:newId(),url:'',alt:'',caption:'',sortOrder:orderedGallery.length}]}})}>＋ ギャラリー写真を追加</button></section>}
  {tab==='topics'&&<section className="admin-card"><h2>お知らせ</h2>{draft.topics.length===0&&<p>まだ登録されていません。</p>}{draft.topics.map(item=><div key={item.id} className="customer-item">{([['title','タイトル'],['date','日付'],['body','本文']] as const).map(([key,label])=><label key={key}>{label}{key==='body'?<textarea className="admin-form-input" rows={4} value={item.body} onChange={e=>edit({...draft,topics:draft.topics.map(x=>x.id===item.id?{...x,body:e.target.value}:x)})}/>:<input type={key==='date'&&!/^\d{4}\.\d{2}$/.test(item.date)?'date':'text'} className="admin-form-input" value={item[key]} onChange={e=>edit({...draft,topics:draft.topics.map(x=>x.id===item.id?{...x,[key]:e.target.value}:x)})}/>}</label>)}<div className="customer-item-actions"><label><input type="checkbox" checked={item.visible} onChange={e=>edit({...draft,topics:draft.topics.map(x=>x.id===item.id?{...x,visible:e.target.checked}:x)})}/> 表示する</label><ConfirmDeleteButton onConfirm={()=>edit({...draft,topics:draft.topics.filter(x=>x.id!==item.id)})}>削除</ConfirmDeleteButton></div></div>)}<button type="button" className="admin-btn admin-btn--secondary" disabled={draft.topics.length>=100} onClick={()=>edit({...draft,topics:[...draft.topics,{id:newId(),title:'',body:'',date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'}),visible:true}]})}>＋ お知らせを追加</button></section>}

  </fieldset>
  <div className="customer-save"><span role="status">{saving?'保存しています…':unknown?'保存結果が不明です':dirty?'未保存の変更があります':'すべて保存済みです'}</span><button type="button" className="admin-btn admin-btn--primary" disabled={!dirty||saving||unknown||conflict||accessBlocked} onClick={()=>void save()}>{saving?'保存中…':'変更を保存'}</button></div>
 </MediaUploadContext>;
}
