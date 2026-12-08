"use client";
import {useState,type ReactNode} from 'react';
export function ConfirmDeleteButton({children,onConfirm,disabled=false,className='admin-btn admin-btn--ghost',message='削除しますか？変更を保存すると反映されます。',confirmLabel='削除する'}:{children:ReactNode;onConfirm:()=>void;disabled?:boolean;className?:string;message?:string;confirmLabel?:string}){
 const [pending,setPending]=useState(false);
 return <span className="delete-confirm-control">{!pending?<button type="button" disabled={disabled} className={className} onClick={()=>setPending(true)}>{children}</button>:<span role="group" aria-label="削除の確認"><span role="status">{message}</span><button type="button" disabled={disabled} className={className} onClick={()=>{setPending(false);onConfirm()}}>{confirmLabel}</button><button type="button" disabled={disabled} className="admin-btn admin-btn--secondary" onClick={()=>setPending(false)}>キャンセル</button></span>}</span>;
}
