'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import {useMediaUpload} from './MediaUploadContext';
import type {DemoSiteContent} from '@/types/demo-content';
import type {ContractTemplateId} from '@/types/demo';
import {sharedHeroCaption,sharedHeroChoices} from '@/lib/stores/shared-hero';
import {OPTIONAL_SECTIONS,SECTION_LABELS,NEWS_CATEGORIES,type HpProduct,type MenuPrice,type ProductPhoto} from '@/types/hp-product';
import {removeCategory,productPrice,pruneProduct,initialProduct} from '@/lib/stores/hp-product';
import {ImageUploadField} from '@/components/admin/ImageUploadField';
import {ConfirmDeleteButton} from '@/components/ui/ConfirmDeleteButton';
const priceLabels={normal:'通常価格',from:'最低価格',range:'価格範囲',market:'時価',contact:'要お問い合わせ',free:'無料',hidden:'非掲載'};
function move<T>(items:T[],index:number,direction:number):T[]{const next=[...items],target=index+direction;if(target<0||target>=next.length)return items;[next[index],next[target]]=[next[target],next[index]];return next;}
export function HpProductEditor({content,onChange,templateId}:{content:DemoSiteContent;onChange:(content:DemoSiteContent)=>void;templateId?:ContractTemplateId}){
 const [categoryName,setCategoryName]=useState('');
 const p=content.product;
 const media=useMediaUpload();
 const latest=useRef(content);
 useLayoutEffect(()=>{latest.current=content;},[content]);
 const batchLock=useRef(false);
 const [batchBusy,setBatchBusy]=useState(false);
 const [batchMessage,setBatchMessage]=useState('');
 const library=[...content.photos.gallery.map(x=>({id:x.id,url:x.url,alt:x.alt})),...(content.importedPhotos??[]),...content.menus.filter(m=>m.imageUrl).map(m=>({id:m.id,url:m.imageUrl,alt:m.name}))];
 function patch(next:HpProduct,base=content){onChange({...base,photos:{...base.photos,hero:next.heroPhotos[0]?.url??'',interior:next.spacePhotos[0]?.url??''},product:pruneProduct(next,base)});}
 if(!p)return <section className="admin-card"><h2>HP掲載設定・商品仕様</h2><p>既存のデータ・掲載状態を保持したまま、掲載設定・おすすめ・カテゴリ・紹介を編集できます。紹介は初期状態で非掲載です。</p><button type="button" className="admin-btn admin-btn--secondary" onClick={()=>patch(initialProduct(content))}>掲載設定を追加</button></section>;
 async function uploadPhotos(key:'heroPhotos'|'conceptPhotos'|'spacePhotos',max:number,files:File[]){
  if(!media||!p||batchLock.current||!files.length)return;
  if(files.length>max-p[key].length){setBatchMessage('残りの登録枠内で画像を選んでください。');return;}
  batchLock.current=true;
  setBatchBusy(true);
  setBatchMessage('');
  const uploaded=new Set<string>();
  let failed=false;
  try{
   for(const file of files){
    try{uploaded.add(await media.upload(file));}
    catch{failed=true;break;}
   }
   const base=latest.current,current=base.product;
   if(!current)return;
   const existing=new Set(current[key].map(photo=>photo.url));
   const added:ProductPhoto[]=[...uploaded].filter(url=>!existing.has(url)).slice(0,Math.max(0,max-current[key].length))
    .map(url=>({id:crypto.randomUUID(),url,alt:'',position:'50% 50%'}));
   if(added.length)patch({...current,[key]:[...current[key],...added]},base);
   setBatchMessage(added.length+'枚を追加しました。'+(failed?
    '登録できなかった画像は元ファイルを保持し、写真ライブラリを確認してください。':'編集内容を保存してください。'));
  }finally{batchLock.current=false;setBatchBusy(false);}
 }
 const photos=(key:'heroPhotos'|'conceptPhotos'|'spacePhotos',label:string,max:number)=><details><summary>{label}（{p[key].filter(photo=>photo.url.trim()).length}/{max}枚）</summary>{media&&process.env.NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED==='isolated-preview'&&<label>{label}の画像を一括追加<input type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" disabled={p[key].length>=max} onChange={event=>{
  const files=Array.from(event.currentTarget.files??[]);event.currentTarget.value='';void uploadPhotos(key,max,files);
 }}/></label>}{p[key].map((photo,index)=><div key={photo.id} className="customer-item"><ImageUploadField library={library} label={label} value={photo.url} onChange={url=>patch({...p,[key]:p[key].map(x=>x.id===photo.id?{...x,url}:x)})} onRemove={()=>patch({...p,[key]:p[key].filter(x=>x.id!==photo.id)})}/><label>写真の説明<input className="admin-form-input" value={photo.alt} onChange={e=>patch({...p,[key]:p[key].map(x=>x.id===photo.id?{...x,alt:e.target.value}:x)})}/></label>{(['横位置','縦位置'] as const).map((axis,i)=><label key={axis}>{axis}<input type="range" min="0" max="100" value={parseInt(photo.position.split(' ')[i])} onChange={e=>{const positions=photo.position.split(' ');positions[i]=e.target.value+'%';patch({...p,[key]:p[key].map(x=>x.id===photo.id?{...x,position:positions.join(' ')}:x)})}}/></label>)}<button type="button" disabled={!index} onClick={()=>patch({...p,[key]:move(p[key],index,-1)})}>上へ</button><button type="button" disabled={index===p[key].length-1} onClick={()=>patch({...p,[key]:move(p[key],index,1)})}>下へ</button><ConfirmDeleteButton message="この写真の割り当てを解除しますか？ 写真本体はライブラリに残ります。" confirmLabel="割り当てを解除する" onConfirm={()=>patch({...p,[key]:p[key].filter(x=>x.id!==photo.id)})}>参照を解除</ConfirmDeleteButton></div>)}<button type="button" disabled={p[key].length>=max} onClick={()=>patch({...p,[key]:[...p[key],{id:crypto.randomUUID(),url:'',alt:'',position:'50% 50%'} satisfies ProductPhoto]})}>写真を追加</button></details>;
 return <section className="admin-card hp-product-editor"><h2>HP掲載設定</h2><fieldset disabled={batchBusy} aria-busy={batchBusy} style={{border:0,margin:0,padding:0,minWidth:0}}><p>店名・ファーストビュー、おすすめ、営業時間・定休日、アクセス・地図、電話番号は必須掲載です。未公開のHPでは、未入力のまま編集・保存できます。</p><div className="customer-form-grid">{OPTIONAL_SECTIONS.map(key=><label key={key}><input type="checkbox" checked={p.visibility[key]} onChange={e=>patch({...p,visibility:{...p.visibility,[key]:e.target.checked}})}/>{SECTION_LABELS[key]}</label>)}</div><p>非掲載にしても登録内容は保持されます。</p>
 <details><summary>店長・シェフ紹介</summary>{([['heading','セクション見出し'],['name','氏名'],['role','肩書き'],['message','紹介文・メッセージ'],['career','経歴・実績']] as const).map(([key,label])=><label key={key} className="admin-form-label">{label}（任意）<textarea className="admin-form-input" value={p.chef[key]} maxLength={key==='message'||key==='career'?4000:200} onChange={e=>patch({...p,chef:{...p.chef,[key]:e.target.value}})}/></label>)}<ImageUploadField library={library} label="紹介写真（任意）" value={p.chef.imageUrl} onChange={imageUrl=>patch({...p,chef:{...p.chef,imageUrl}})}/></details>
 <details><summary>メニューカテゴリ・おすすめ・税込価格</summary><p>おすすめは登録済みメニューから1〜6品選択してください。未公開のHPでは、未選択のまま保存できます。非表示のメニューはおすすめにも表示されません。</p>{p.categories.map((c,index)=><div key={c.id} className="customer-item-actions"><input aria-label="カテゴリ名" maxLength={80} value={c.name} onChange={e=>patch({...p,categories:p.categories.map(x=>x.id===c.id?{...x,name:e.target.value}:x)})}/><button type="button" disabled={!index} onClick={()=>patch({...p,categories:move(p.categories,index,-1)})}>上へ</button><button type="button" disabled={index===p.categories.length-1} onClick={()=>patch({...p,categories:move(p.categories,index,1)})}>下へ</button><ConfirmDeleteButton onConfirm={()=>patch(removeCategory(p,c.id))}>削除して未分類へ</ConfirmDeleteButton></div>)}<label>新しいカテゴリ<input value={categoryName} maxLength={80} onChange={e=>setCategoryName(e.target.value)}/></label><button type="button" disabled={!categoryName.trim()||p.categories.length>=20} onClick={()=>{patch({...p,categories:[...p.categories,{id:crypto.randomUUID(),name:categoryName.trim()}]});setCategoryName('')}}>カテゴリを追加</button>
 <h3>おすすめの表示順</h3>{p.recommendedIds.map((id,index)=><div key={id}>{content.menus.find(m=>m.id===id)?.name}<button type="button" disabled={!index} onClick={()=>patch({...p,recommendedIds:move(p.recommendedIds,index,-1)})}>上へ</button><button type="button" disabled={index===p.recommendedIds.length-1} onClick={()=>patch({...p,recommendedIds:move(p.recommendedIds,index,1)})}>下へ</button></div>)}
 {content.menus.map((m,index)=>{const d=p.menuDetails[m.id]??{},price=d.price;const set=(value:typeof d)=>patch({...p,menuDetails:{...p.menuDetails,[m.id]:value}});return <fieldset key={m.id} className="customer-item"><legend>{m.name||'名前未入力のメニュー'}</legend><label><input type="checkbox" checked={p.recommendedIds.includes(m.id)} disabled={!p.recommendedIds.includes(m.id)&&p.recommendedIds.length>=6} onChange={e=>patch({...p,recommendedIds:e.target.checked?[...p.recommendedIds,m.id]:p.recommendedIds.filter(id=>id!==m.id)})}/>おすすめ</label><label>カテゴリ<select value={d.categoryId??''} onChange={e=>set({...d,categoryId:e.target.value||undefined})}><option value="">未分類</option>{p.categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>価格形式<select value={price?.kind??'legacy'} onChange={e=>{const kind=e.target.value as MenuPrice['kind']|'legacy';set({...d,price:kind==='legacy'?undefined:{kind,...(['normal','from','range'].includes(kind)?{amount:undefined}:{}),...(kind==='range'?{maximum:undefined}:{})}})}}><option value="legacy">既存の価格を維持</option>{Object.entries(priceLabels).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>{price&&['normal','from','range'].includes(price.kind)&&<label>税込金額（円）<input type="number" min="0" step="1" max="999999999" value={price.amount??''} onChange={e=>set({...d,price:{...price,amount:e.target.value===''?undefined:Number(e.target.value)}})}/></label>}{price?.kind==='range'&&<label>上限金額（円）<input type="number" min={price.amount??0} step="1" max="999999999" value={price.maximum??''} onChange={e=>set({...d,price:{...price,maximum:e.target.value===''?undefined:Number(e.target.value)}})}/></label>}<p>表示：{productPrice(price,m.price)||'非掲載'}</p><button type="button" disabled={!index} onClick={()=>onChange({...content,menus:move(content.menus,index,-1).map((x,i)=>({...x,sortOrder:i}))})}>表示順を上へ</button><button type="button" disabled={index===content.menus.length-1} onClick={()=>onChange({...content,menus:move(content.menus,index,1).map((x,i)=>({...x,sortOrder:i}))})}>表示順を下へ</button></fieldset>})}</details>
 <details><summary>お知らせのカテゴリ・写真・先頭固定</summary>{content.topics.map(t=>{const d=p.newsDetails[t.id]??{category:'',imageUrl:'',pinned:false};return <div className="customer-item" key={t.id}><h3>{t.title||'タイトル未入力'}</h3><label>カテゴリ<select value={d.category} onChange={e=>patch({...p,newsDetails:{...p.newsDetails,[t.id]:{...d,category:e.target.value as typeof d.category}}})}>{NEWS_CATEGORIES.map(c=><option key={c} value={c}>{c||'カテゴリなし'}</option>)}</select></label><label><input type="checkbox" checked={d.pinned} onChange={e=>patch({...p,newsDetails:{...Object.fromEntries(Object.entries(p.newsDetails).map(([id,v])=>[id,{...v,pinned:false}])),[t.id]:{...d,pinned:e.target.checked}}})}/>先頭に固定（最大1件）</label><ImageUploadField library={library} label="お知らせ写真" value={d.imageUrl} onChange={imageUrl=>patch({...p,newsDetails:{...p.newsDetails,[t.id]:{...d,imageUrl}}})}/></div>})}</details>
 {photos('heroPhotos','ファーストビュー',5)}
 {templateId&&<details><summary>無料の共通FV画像から選ぶ</summary><p>{sharedHeroCaption}</p>
  {sharedHeroChoices(templateId).map(choice=><button type="button" className="admin-btn" key={choice.id}
   disabled={p.heroPhotos.length>=5||p.heroPhotos.some(photo=>photo.url===choice.url)}
   onClick={()=>patch({...p,heroPhotos:[...p.heroPhotos,{id:choice.id,url:choice.url,alt:sharedHeroCaption,position:'50% 50%'}]})}>
   {/* Static WebP is served as-is to avoid request-time image transformations. */}
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img src={choice.url} width={120} height={72} loading="lazy" alt=""/>{choice.name}を追加
  </button>)}
 </details>}
 {photos('conceptPhotos','店舗コンセプト',3)}{photos('spacePhotos','店内・空間',10)}</fieldset>
 {batchBusy&&<p role="status">画像を登録しています…</p>}{batchMessage&&<p role="status">{batchMessage}</p>}
 </section>;
}
