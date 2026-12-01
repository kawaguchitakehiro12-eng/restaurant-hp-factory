import 'server-only';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import {CONTRACT_CONSENT_KEYS} from './contract-consents';
import type {DocumentRecord} from './document-pdf-v1';

const labels:Record<typeof CONTRACT_CONSENT_KEYS[number],string>={monthly_price:'月額料金（税込）',no_initial_fee:'初期費用なし',no_proration:'初月日割りなし',minimum_six_months:'契約開始月を含む最低利用期間6か月',no_early_cancellation:'最低利用期間中は解約不可',minimum_total:'最低利用期間の料金総額',automatic_renewal:'最低利用期間終了後は1か月単位で自動更新',automatic_card_payment:'クレジットカードによる自動決済',next_month_twentieth:'利用月の翌月20日に通常決済',arrears_policy:'未収時の公開停止・強制解約条件',terms:'利用規約',privacy:'プライバシーポリシー'};
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const clean=(v:unknown)=>typeof v==='string'?v.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,''):'';
const stable=(v:unknown)=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
const hash=(v:string|Uint8Array)=>createHash('sha256').update(v).digest('hex');

/** Separate version; historical v1 renderer is deliberately untouched. Not an original-file archive. */
export async function renderContractPdfV2(record:DocumentRecord){
 if(record.kind!=='contract_confirmation'||!record.number||!Number.isFinite(Date.parse(record.created_at))||!record.canonical||Buffer.byteLength(record.canonical)>700000||hash(record.canonical)!==record.sha256)throw Error('DOCUMENT_INTEGRITY');
 const envelope=object(record.document),source=object(envelope.sourcePayload);
 if(stable(JSON.parse(record.canonical))!==stable(envelope)||source.version!==2||source.mode!=='stripe_test')throw Error('DOCUMENT_INTEGRITY');
 const person=object(source.contractor),price=object(source.price),signature=object(source.signature),consents=object(source.consents),verification=object(source.verification),email=object(verification.email),card=object(verification.card);
 if(!clean(signature.name)||!clean(person.storeName)||!clean(person.representative)||!clean(source.acceptedAt)||card.livemode!==false||card.provider!=='stripe_test'||CONTRACT_CONSENT_KEYS.some(k=>consents[k]!==true)||![price.netYen,price.taxYen,price.grossYen].every(n=>Number.isSafeInteger(n)&&Number(n)>=0)||Number(price.netYen)+Number(price.taxYen)!==price.grossYen||!Number.isSafeInteger(Number(price.grossYen)*6))throw Error('DOCUMENT_EVIDENCE_INCOMPLETE');
 for(const key of ['terms','privacy']){const legal=object(source[key]);if(!clean(legal.version)||!clean(legal.text)||hash(String(legal.text))!==legal.sha256)throw Error('DOCUMENT_LEGAL_INTEGRITY');}
 const fontPath=path.join(process.cwd(),'assets/fonts/BIZUDPGothic-Regular.ttf'),manifest=JSON.parse(await readFile(path.join(process.cwd(),'assets/fonts/manifest.json'),'utf8'));
 if(hash(await readFile(fontPath)).toUpperCase()!==manifest.sha256.toUpperCase())throw Error('DOCUMENT_FONT_INTEGRITY');
 const issued=new Date(record.created_at),pdf=new PDFDocument({font:fontPath,size:'A4',margins:{top:44,bottom:62,left:44,right:44},bufferPages:true,info:{Title:'契約確認書',Author:'SAKUPAGE',Producer:'SAKUPAGE contract renderer v2',CreationDate:issued,ModDate:issued}});
 const chunks:Buffer[]=[],result=new Promise<Uint8Array>((resolve,reject)=>{pdf.on('data',b=>chunks.push(Buffer.from(b)));pdf.on('error',reject);pdf.on('end',()=>resolve(new Uint8Array(Buffer.concat(chunks))));});
 const line=(v:string,size=10.5)=>{pdf.fontSize(size).fillColor('#22272b').text(clean(v),{width:507,lineGap:4});};
 const section=(v:string)=>{pdf.moveDown(.7);line(v,14);pdf.moveDown(.3);};
 const yen=(v:unknown)=>'¥'+Number(v).toLocaleString('ja-JP');
 line('SAKUPAGE 契約確認書',20);
 // Always test-only: no issuer/legal approval can accidentally promote this test-mode renderer.
 pdf.fontSize(10).fillColor('#b31e1e').text('テスト契約・検証用（正式証憑として使用しないでください）');pdf.moveDown(.7);
 line('発行番号：'+record.number);line('契約ID：'+clean(source.contractId));
 line('同意日時：'+new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'medium'}).format(new Date(String(source.acceptedAt))));
 section('契約者・店舗');
 const fields=[['法人名','legalName'],['屋号','tradeName'],['代表者','representative'],['申込者','applicant'],['契約者住所','address'],['電話番号','phone'],['メール','email'],['請求書宛名','invoiceName'],['法人番号','corporateNumber'],['店舗名','storeName'],['店舗住所','storeAddress'],['店舗電話番号','storePhone']];
 for(const [label,key]of fields)if(clean(person[key]))line(label+'：'+clean(person[key]));
 section('料金・契約条件');line('月額：'+yen(price.grossYen)+'（税込） / '+yen(price.netYen)+'（税別）');line('消費税額：'+yen(price.taxYen));line('最低利用期間の総額：'+yen(Number(price.grossYen)*6)+'（税込）');
 line('契約・請求・解約は1店舗・1HP単位。最低利用期間後の解約は申請月末で終了します。');
 for(const key of CONTRACT_CONSENT_KEYS)line('同意済み：'+labels[key]);
 section('署名・確認結果');line('署名氏名：'+clean(signature.name));if(signature.corporateAuthority===true)line('法人の申込権限について確認済み');line('メール認証確認日時：'+clean(email.confirmedAt));line('カード有効性確認日時：'+clean(card.verifiedAt));line('カード登録時の初月料金決済は行いません。');
 section('希望ドメイン（取得・空き状況は未確定）');for(let index=1;index<=5;index++)if(clean(person['domain'+index]))line('第'+index+'希望：'+clean(person['domain'+index]));
 for(const key of ['terms','privacy']){const legal=object(source[key]);section((key==='terms'?'利用規約':'プライバシーポリシー')+' / '+clean(legal.version));line(clean(legal.text));line('本文SHA-256：'+clean(legal.sha256),8);}
 section('記録の整合性');line('記録SHA-256：'+record.sha256,8);line('法務・税務要件及び発行事業者情報は正式運用前の確認対象です。');
 const pages=pdf.bufferedPageRange();for(let n=pages.start;n<pages.start+pages.count;n++){pdf.switchToPage(n);pdf.fontSize(8).fillColor('#666666').text('SAKUPAGE / '+(n+1)+' / '+pages.count,44,802,{lineBreak:false});}pdf.end();return result;
}
