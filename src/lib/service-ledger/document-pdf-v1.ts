import 'server-only';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import PDFDocument from 'pdfkit';
const titles:Record<string,string>={contract_confirmation:'契約確認書',invoice:'請求書',receipt:'領収書',refund:'返金明細書',credit_note:'請求訂正書',invoice_cancellation:'請求取消書'};
export type DocumentRecord={id:string;kind:string;number:string;document:Record<string,unknown>;canonical:string;sha256:string;created_at:string};
let fontBytes:Promise<Uint8Array>|undefined;
async function font(){fontBytes??=(async()=>{const base=path.join(process.cwd(),'assets/fonts'),manifest=JSON.parse(await readFile(path.join(base,'manifest.json'),'utf8')),bytes=await readFile(path.join(base,'BIZUDPGothic-Regular.ttf'));if(createHash('sha256').update(bytes).digest('hex').toUpperCase()!==manifest.sha256.toUpperCase())throw Error('DOCUMENT_FONT_INTEGRITY');return new Uint8Array(bytes);})();return fontBytes;}
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const text=(v:unknown)=>typeof v==='string'?v.replace(/[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g,''):'';
const yen=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?'¥'+v.toLocaleString('ja-JP'):'';
/** Frozen renderer v1: retain this implementation/font for immutable historical snapshots. */
export async function renderDocumentPdfV1(record:DocumentRecord){
 if(!titles[record.kind]||!record.canonical||createHash('sha256').update(record.canonical).digest('hex')!==record.sha256||record.canonical.length>700000||!record.number||!Number.isFinite(Date.parse(record.created_at)))throw Error('DOCUMENT_INTEGRITY');
 const parsed=JSON.parse(record.canonical),doc=obj(record.document);if(JSON.stringify(parsed)!==JSON.stringify(doc)){
  // PostgreSQL jsonb order may differ in transport. Compare sorted key semantics.
  const canonicalize=(v:unknown):string=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
  if(canonicalize(parsed)!==canonicalize(doc))throw Error('DOCUMENT_INTEGRITY');
 }
 await font(); // Verify the immutable local font asset before constructing a document.
 const issued=new Date(record.created_at),pdf=new PDFDocument({size:'A4',margins:{top:44,bottom:62,left:44,right:44},bufferPages:true,font:path.join(process.cwd(),'assets/fonts/BIZUDPGothic-Regular.ttf'),info:{Title:titles[record.kind],Author:'SAKUPAGE',Producer:'SAKUPAGE document renderer v1',Creator:'SAKUPAGE',CreationDate:issued,ModDate:issued}});
 const chunks:Buffer[]=[],complete=new Promise<Uint8Array>((resolve,reject)=>{pdf.on('data',chunk=>chunks.push(Buffer.from(chunk)));pdf.on('error',reject);pdf.on('end',()=>resolve(new Uint8Array(Buffer.concat(chunks))));});
 const newline=()=>{pdf.moveDown(.7);};
 function line(value:string,large=false){pdf.fontSize(large?20:10.5).fillColor('#22272b').text(text(value),{width:507,lineGap:4});if(large)pdf.moveDown(.45);}
 line('SAKUPAGE',true);line(titles[record.kind],true);
 if(doc.taxReviewRequired!==false){pdf.fontSize(10).fillColor('#b31e1e').text('検証用・税務確認前（正式証憑として使用しないでください）',{width:507});newline();newline();}
 const source=obj(doc.sourcePayload),contractor=obj(doc.contractor),price=obj(source.price??source.originalPrice);
 line('発行番号：'+record.number);line('発行日時：'+new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'}).format(issued));
 const issuer=obj(doc.issuer);
 if(Number.isSafeInteger(issuer.identityRevision)&&issuer.legalIdentityConfigured===true){
  line('発行事業者：'+text(issuer.legalName));
  if(text(issuer.tradeName))line('屋号：'+text(issuer.tradeName));
  line('発行事業者住所：'+text(issuer.address));
 }
 line('宛名：'+(text(contractor.invoiceName)||text(contractor.legalName)||text(contractor.name)||text(contractor.representative)||'（未設定）'));
 line('店舗：'+text(doc.storeName));if(source.period)line('対象利用月：'+text(source.period).slice(0,7));
 if(source.dueOn)line('通常決済日：'+text(source.dueOn));newline();
 if(yen(source.amountYen))line('今回金額（税込）：'+yen(source.amountYen),true);else if(yen(price.grossYen))line('請求金額（税込）：'+yen(price.grossYen),true);
 if(yen(price.netYen))line('元請求税別金額：'+yen(price.netYen));if(yen(price.taxYen))line('元請求消費税額：'+yen(price.taxYen));if(typeof price.taxBps==='number')line('元請求税率：'+price.taxBps/100+'%');
 if(source.additionalCreditYen!==undefined)line('今回追加の請求減額：'+yen(source.additionalCreditYen));if(source.existingCreditAppliedYen!==undefined)line('既存減額分の充当：'+yen(source.existingCreditAppliedYen));
 if(source.reason){newline();line('理由：'+text(source.reason));}
 if(record.kind==='contract_confirmation'){newline();line('契約条件');line('月額：'+yen(obj(source.price).grossYen)+'（税込）');line('初期費用なし・初月日割りなし・最低利用期間6か月');line('最低利用期間終了後の解約は申請月末で終了');for(const [label,key]of [['利用規約','terms'],['プライバシーポリシー','privacy']]){const legal=obj(source[key]);if(legal.text){newline();line(label+' / '+text(legal.version));line(text(legal.text));}}}
 newline();line('記録の検証SHA-256：');line(record.sha256);line('発行事業者情報・税務要件は正式運用前の確認対象です。');
 const pages=pdf.bufferedPageRange();for(let index=pages.start;index<pages.start+pages.count;index++){pdf.switchToPage(index);pdf.fontSize(8).fillColor('#666666').text('SAKUPAGE  /  '+(index+1)+' / '+pages.count,44,802,{lineBreak:false});}
 pdf.end();return complete;
}
