import {supportUuid} from '@/lib/service-ledger/support-v1';
import {LedgerDomainCommand} from './LedgerDomainCommand';
import {LedgerRegistrarCheck} from './LedgerRegistrarCheck';
import {domainResubmissionEnabled} from '@/lib/service-ledger/config';

const states = {
 requested: '申請受付',
 approved: '内部承認済み',
 renewal_stopped: '台帳上の更新停止',
} as const;
const yen = (value:number|null) => value===null?'未登録':value.toLocaleString('ja-JP')+'円';
const validEstimate = (value:unknown):value is number|null =>
 value===null||(typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=2500);

export function LedgerDomainStatus({siteId,data,candidates,owner=false}:{siteId:string;data:unknown;candidates?:unknown;owner?:boolean}){
 const payload=data as {siteId?:unknown;externalVerified?:unknown;purchaseAuthorized?:unknown;item?:unknown}|null;
 const item=payload?.item as Record<string,unknown>|null|undefined;
 const state=item?.state;
 const list=candidates as {candidates?:unknown;canResubmit?:unknown;revision?:unknown}|null;
 const validPayload=payload?.siteId===siteId&&payload.externalVerified===false&&payload.purchaseAuthorized===false;
 const date=typeof item?.quoteAt==='string'?new Date(item.quoteAt):null;
 let content;
 if(validPayload&&item===null){
  content=<><p>この店舗のドメイン申請はありません。</p>{owner&&<LedgerDomainCommand siteId={siteId} revision={0} state={null}/>}</>;
 }else if(validPayload&&item&&typeof state==='string'&&Object.hasOwn(states,state)
  &&supportUuid(item.contractId)
  &&typeof item.revision==='number'&&Number.isSafeInteger(item.revision)&&item.revision>0
  &&(item.domain===null||(typeof item.domain==='string'&&/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.com$/.test(item.domain)))
  &&validEstimate(item.registrationEstimateYen)&&validEstimate(item.renewalEstimateYen)
  &&(item.quoteAt===null||(date&&Number.isFinite(date.getTime())))
  &&item.renewalEnabled===false&&typeof item.externalStopPending==='boolean'){
  content=<>
   <dl>
    <dt>台帳の状態</dt><dd>{states[state as keyof typeof states]}</dd>
    <dt>候補ドメイン</dt><dd>{item.domain??'未選定'}</dd>
    <dt>取得費用の見積もり</dt><dd>{yen(item.registrationEstimateYen)}</dd>
    <dt>年間更新費用の見積もり</dt><dd>{yen(item.renewalEstimateYen)}</dd>
    <dt>見積もり確認日時（日本時間）</dt>
    <dd>{date?<time dateTime={date.toISOString()}>{date.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}</time>:'未登録'}</dd>
   </dl>
   {item.externalStopPending&&<p>レジストラ側の自動更新停止は確認待ちです。</p>}
   {list?.revision===item.revision&&Array.isArray(list.candidates)&&list.candidates.length>0&&
    list.candidates.every(host=>typeof host==='string')&&<section>
    <h3>現在の希望候補</h3>
    <ol>{list.candidates.map(host=><li key={host}>{host}</li>)}</ol>
    {list.canResubmit===true&&<p>顧客からの再提出を受け付けています。</p>}
   </section>}
   {owner&&state!=='renewal_stopped'&&<LedgerDomainCommand siteId={siteId} revision={item.revision} state={state as 'requested'|'approved'}/>}
   {owner&&state==='requested'&&domainResubmissionEnabled(siteId)&&process.env.SALES_REGISTRAR_CHECK_ENABLED==='true'&&<LedgerRegistrarCheck site={siteId}/>}
  </>;
 }else{
  content=<p role="alert">ドメイン台帳を確認できませんでした。時間をおいて再読み込みしてください。</p>;
 }
 return <section className="admin-card" aria-labelledby="ledger-domain-title">
  <h2 id="ledger-domain-title">ドメインの申請状況</h2>
  <p>レジストラの取得・接続状況は未確認です。</p>
  {content}
 </section>;
}
