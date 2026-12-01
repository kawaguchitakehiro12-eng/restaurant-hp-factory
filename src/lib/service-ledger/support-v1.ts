export const supportCategories={system:'システム不具合',appearance:'HP表示異常',login:'ログイン障害',contract:'契約・解約',billing:'請求・決済',security:'セキュリティ・個人情報'} as const;
export const supportStates={open:'未対応',in_progress:'対応中',waiting_customer:'顧客返信待ち',closed:'対応完了'} as const;
export const supportUuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export type SupportCommand={action:'create'|'reply'|'state';data:Record<string,string>;requestId:string;revision:number|null};
export function parseSupportCommand(value:unknown):SupportCommand{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid');
 const b=value as Record<string,unknown>,d=b.data as Record<string,unknown>;
 if(Object.keys(b).some(k=>!['action','data','requestId','revision'].includes(k))||!supportUuid(b.requestId)||!d||typeof d!=='object'||Array.isArray(d))throw Error('invalid');
 const text=(k:string,max:number)=>typeof d[k]==='string'&&(d[k] as string).trim().length>0&&(d[k] as string).length<=max;
 if(b.action==='create'){
  if(b.revision!==null||Object.keys(d).some(k=>!['category','subject','body'].includes(k))||typeof d.category!=='string'||!Object.hasOwn(supportCategories,d.category)||!text('subject',200)||!text('body',4000))throw Error('invalid');
 }else if(b.action==='reply'||b.action==='state'){
  if(!supportUuid(d.ticketId)||!Number.isSafeInteger(b.revision)||Number(b.revision)<1||Object.keys(d).some(k=>!['ticketId',b.action==='reply'?'body':'state'].includes(k)))throw Error('invalid');
  if(b.action==='reply'?!text('body',4000):typeof d.state!=='string'||!Object.hasOwn(supportStates,d.state))throw Error('invalid');
 }else throw Error('invalid');
 return b as SupportCommand;
}
// Never expose arbitrary sales_actions results (provider reservations contain internal data).
export function supportReceipt(value:unknown,requestId:string){
 if(!value||typeof value!=='object')return null;const r=value as Record<string,unknown>;
 if(r.saved!==true||r.requestId!==requestId||!supportUuid(r.ticketId)||!Number.isSafeInteger(r.revision)||Number(r.revision)<1)return null;
 return {saved:true,requestId,ticketId:r.ticketId,revision:Number(r.revision),replayed:r.replayed===true};
}
