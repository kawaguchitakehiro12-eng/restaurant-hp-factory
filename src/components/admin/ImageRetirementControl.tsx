'use client';

import Link from 'next/link';
import {useRef,useState} from 'react';
import {ConfirmDeleteButton} from '@/components/ui/ConfirmDeleteButton';

type ImageReservation={id:string;thumbnailId:string;reserved:boolean};
const endpoint='/api/admin/image-retirement';
const imagePath='/api/admin/media/synthetic-hp-customer-qa-20261206';
const validId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function ImageRetirementControl(){
 const lock=useRef(false);
 const [images,setImages]=useState<ImageReservation[]|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [reauth,setReauth]=useState(false);

 async function run(id?:string){
  if(lock.current)return;
  lock.current=true;
  setBusy(true);
  setReauth(false);
  setMessage('');
  try{
   const response=await fetch(endpoint,{
    method:id?'POST':'GET',cache:'no-store',
    ...(id?{headers:{'Content-Type':'application/json'},body:JSON.stringify({imageId:id})}:{}),
    signal:AbortSignal.timeout(12000),
   });
   if(response.status===401||response.status===403){
    setMessage(id?'削除予約は記録されませんでした。二要素再認証後に画像一覧を再取得してください。':'画像一覧を取得できませんでした。');
    setReauth(true);
    return;
   }
   if(id&&response.status===409){setMessage('下書きまたは公開版から参照されているため、予約できません。');return;}
   const result=await response.json();
   if(!response.ok||result.testOnly!==true)throw Error();
   if(id){
    if(result.state!=='reserved')throw Error();
    setImages(previous=>previous?.map(image=>image.id===id?{...image,reserved:true}:image)??null);
    setMessage('削除を予約しました。');
   }else{
    if(result.state!=='ready'||!Array.isArray(result.images)||result.images.length>500||
     !result.images.every((image:ImageReservation)=>image&&typeof image.id==='string'&&validId.test(image.id)&&
      typeof image.thumbnailId==='string'&&validId.test(image.thumbnailId)&&typeof image.reserved==='boolean'))throw Error();
    setImages(result.images);
   }
  }catch{setMessage('結果を確認できません。画像一覧を再取得してください。');}
  finally{setBusy(false);lock.current=false;}
 }

 return <section className="admin-card">
  <h2>隔離店舗の画像削除予約</h2>
  <p>下書きと公開版の参照を確認して予約を記録します。画像の物理削除は停止中です。</p>
  <button type="button" className="admin-btn" disabled={busy} onClick={()=>void run()}>画像一覧を取得</button>
  {reauth&&<p role="alert"><Link href="/admin/security" target="_blank" rel="noopener noreferrer">二要素再認証</Link>後に再取得してください。</p>}
  {message&&<p role="status">{message}</p>}
  {images?.length===0&&<p>登録済み画像はありません。</p>}
  {Boolean(images?.length)&&<ul>{images?.map(image=><li key={image.id}>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img alt="" loading="lazy" width={80} height={60} src={imagePath+'?asset='+encodeURIComponent(image.thumbnailId)+'&size=thumb'}/>
   <span>画像 {image.id.slice(0,8)}</span>{' '}
   <ConfirmDeleteButton className="admin-btn" disabled={busy||image.reserved}
    message="この画像の削除を予約しますか？ 参照中の画像は予約できません。"
    confirmLabel="予約を確定" onConfirm={()=>void run(image.id)}>{image.reserved?'予約済み':'削除を予約'}</ConfirmDeleteButton>
  </li>)}</ul>}
 </section>;
}
