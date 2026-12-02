import 'server-only';
import {civilDate} from '@/lib/operations/model';
import {paymentSchedule} from './policy';
import {supportUuid} from './support-v1';
import type {TestMailEnvelope} from './mail-dispatch-v1';
type Outbox={siteId:string;kind:string;dedupeKey:string;createdAt:string;payload:Record<string,unknown>};
type Context={siteName:string;from:string;recipient:{accountId:string;email:string;verified:boolean};contract:{id:string;siteId:string;customerId:string;state:string;endKind:string|null;endOn:string|null}};
/** Trusted server context only; historical unbound records require review, never guessed recipients. */
export function prepareCancellationTestNoticeV1(outbox:Outbox,context:Context,now=Date.now()):{outcome:'ready';envelope:TestMailEnvelope}|{outcome:'obsolete'|'needs_review'}{
 const p=outbox.payload,c=context.contract;
 if(outbox.kind!=='cancellation'||p.testOnly!==true||!supportUuid(p.contractId)||!supportUuid(p.requestId)||typeof p.customerId!=='string')return{outcome:'needs_review'};
 if(outbox.siteId!==c.siteId||p.contractId!==c.id||p.customerId!==c.customerId||context.recipient.accountId!==c.customerId||outbox.dedupeKey!==p.requestId+':cancel')throw Error('CANCELLATION_MAIL_BINDING');
 if(!['cancellation_requested','ended'].includes(c.state)||c.endKind!=='voluntary'||!c.endOn)return{outcome:'obsolete'};
 const endOn=civilDate(c.endOn),month=endOn.slice(0,7),[y,m]=month.split('-').map(Number),paymentOn=paymentSchedule(month).normal;
 if(endOn!==new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)||p.endOn!==endOn||p.finalServiceMonth!==month||p.finalPaymentOn!==paymentOn)throw Error('CANCELLATION_MAIL_DATES');
 const received=Date.parse(outbox.createdAt),mail=(v:unknown)=>typeof v==='string'&&/^[^\s<>@]+@[^\s<>@]+\.invalid$/.test(v);
 if(!Number.isFinite(now)||!Number.isFinite(received)||received>now||context.recipient.verified!==true||!mail(context.from)||!mail(context.recipient.email)||typeof context.siteName!=='string'||!context.siteName.trim()||context.siteName.length>200)throw Error('CANCELLATION_MAIL_CONTEXT');
 const name=context.siteName.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,''),at=new Date(received).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});
 return{outcome:'ready',envelope:{from:context.from,to:context.recipient.email,subject:'【SAKUPAGE】解約申請の受付記録',testOnly:true,text:`店舗名：${name}\n受付日時：${at}（日本時間）\n受付時点の契約終了予定日：${endOn}\n最終利用月：${month}\n最終利用月の通常決済日：${paymentOn}\n\n契約終了日の翌日午前0時（日本時間）にHPの外部公開を停止します。日割り計算はありません。過去の未収金は引き続きお支払いの対象です。\n\n本メールは申請受付時点の記録です。契約終了前に解約を取り消した場合を含め、現在の契約状態は顧客管理画面の契約情報で確認してください。\nこの検証環境では実メール送信は行っていません。`}};
}
