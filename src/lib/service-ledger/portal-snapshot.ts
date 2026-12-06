import {civilDate,firstCancellationDate} from '@/lib/operations/model';
import {invoiceBalance,validatePrice,paymentSchedule} from './policy';
import type {PriceSnapshot,LedgerInvoice} from './model';
export type PortalContract={id:string;state:string;startOn:string|null;endOn:string|null;endKind:string|null;reminderOn:string|null;revision:number;price:PriceSnapshot;termsVersion:string};
export type PortalInvoice={id:string;period:string;dueOn:string;price:PriceSnapshot;paidYen:number;refundedYen:number;creditedYen:number;balanceYen:number;formalArrears:boolean;paymentPending:boolean;revision:number|null;state:string;label:string};
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('PORTAL_RESPONSE_INVALID');return v as Record<string,unknown>;};
const text=(v:unknown)=>{if(typeof v!=='string'||!v)throw Error('PORTAL_RESPONSE_INVALID');return v;};
const amount=(v:unknown)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)throw Error('PORTAL_MONEY_INVALID');return v;};
const date=(v:unknown)=>v===null?null:civilDate(v);
export function canonicalPortalSnapshot(value:unknown,siteId:string){
 const root=object(value),data=object(root.data),today=civilDate(root.checkedOn);
 if(!['owner','staff','customer'].includes(String(data.role))||!['draft','published','suspended'].includes(String(data.publication))||!Array.isArray(data.contracts)||!Array.isArray(data.invoices)||!Array.isArray(data.attempts))throw Error('PORTAL_RESPONSE_INVALID');
 const contracts:PortalContract[]=data.contracts.map(value=>{const c=object(value);if(c.site_id!==siteId||!['pending','active','cancellation_requested','ended','cancelled'].includes(String(c.state)))throw Error('PORTAL_HP_MISMATCH');const price=validatePrice(c.price as PriceSnapshot),revision=amount(c.revision);if(revision<1)throw Error('PORTAL_REVISION_INVALID');return{id:text(c.id),state:String(c.state),startOn:date(c.start_on),endOn:date(c.ended_on),endKind:c.end_kind===null?null:text(c.end_kind),reminderOn:date(c.reminder_on),revision,price,termsVersion:typeof object(c.terms).version==='string'?String(object(c.terms).version):''};});
 const invoices:PortalInvoice[]=data.invoices.map(value=>{const i=object(value);if(i.site_id!==siteId||!['issued','void'].includes(String(i.state)))throw Error('PORTAL_HP_MISMATCH');const price=validatePrice(i.price as PriceSnapshot),paid=amount(i.paid_yen),refunded=amount(i.refunded_yen),credited=amount(i.credited_yen),balance=amount(i.balanceYen),calculated=invoiceBalance({id:text(i.id),hpId:siteId,contractId:text(i.contract_id),serviceMonth:civilDate(i.period).slice(0,7),dueOn:civilDate(i.due_on),state:i.state as LedgerInvoice['state'],price,paidYen:paid,refundedYen:refunded,creditedYen:credited,arrearsConfirmedAt:i.arrears_confirmed_at===null?null:text(i.arrears_confirmed_at)});
  if(calculated.outstandingYen!==balance)throw Error('PORTAL_BALANCE_MISMATCH');
  const related=data.attempts as Record<string,unknown>[],unknown=related.some(a=>a.invoice_id===i.id&&['pending','processing','unknown','requires_action'].includes(String(a.state))),failed=related.some(a=>a.invoice_id===i.id&&['failed','blocked'].includes(String(a.state))),formal=i.arrears_confirmed_at!==null&&balance>0;
  return{id:String(i.id),period:String(i.period),dueOn:String(i.due_on),price,paidYen:paid,refundedYen:refunded,creditedYen:credited,balanceYen:balance,formalArrears:formal,paymentPending:unknown,revision:i.revision===undefined?null:amount(i.revision),state:String(i.state),label:i.state==='void'?'請求取消':balance===0?refunded>0?'返金・精算済み':credited>0?'減額・精算済み':'入金済み':formal?'正式未収':unknown?'処理・結果確認中':failed?'再請求・カード変更待ち':'未決済'};
 });
 const contract=contracts.at(-1)??null,ended=Boolean(contract&&(['ended','cancelled'].includes(contract.state)||contract.endOn&&today>contract.endOn)),firstCancel=contract?.startOn?firstCancellationDate(contract.startOn):null;
 const outstanding=amount(invoices.reduce((sum,i)=>sum+i.balanceYen,0));
 const arrears=amount(invoices.filter(i=>i.formalArrears).reduce((sum,i)=>sum+i.balanceYen,0));
 const receivedYen=amount(invoices.reduce((sum,i)=>sum+i.paidYen,0));
 const returnedYen=amount(invoices.reduce((sum,i)=>sum+i.refundedYen,0));
 const netReceivedYen=amount(receivedYen-returnedYen);
 const nextDue=invoices.filter(i=>i.balanceYen>0&&i.dueOn>=today&&i.state==='issued').map(i=>i.dueOn).sort()[0]??null;
 const notices=(Array.isArray(data.notices)?data.notices:[]).flatMap(value=>{
  const notice=value as Record<string,unknown>|null;
  if(!notice||!contract||notice.site_id!==siteId||notice.contract_id!==contract.id||notice.executed_at||
   !['suspend','force_end'].includes(String(notice.kind))||typeof notice.id!=='string'||typeof notice.reason!=='string'||
   typeof notice.portal_published_at!=='string'||!Number.isFinite(Date.parse(notice.portal_published_at)))return [];
  return [{id:notice.id,kind:String(notice.kind),reason:notice.reason,publishedAt:notice.portal_published_at}];
 });
 const minimumEnd=firstCancel?new Date(Date.parse(firstCancel+'T00:00:00Z')-86400000).toISOString().slice(0,10):null;const finalPaymentOn=contract?.endOn?paymentSchedule(contract.endOn.slice(0,7)).normal:null;
 return{role:String(data.role),today,contracts,contract,invoices,notices,ended,firstCancel,minimumEnd,finalPaymentOn,canCancel:Boolean(data.role==='customer'&&contract?.state==='active'&&!ended&&firstCancel&&today>=firstCancel),canWithdraw:Boolean(data.role==='customer'&&contract?.state==='cancellation_requested'&&contract.endKind==='voluntary'&&!ended),canRemind:Boolean(data.role==='customer'&&contract?.state==='active'&&!ended&&firstCancel&&today<firstCancel),outstanding,arrears,receivedYen,returnedYen,netReceivedYen,arrearsCount:invoices.filter(i=>i.formalArrears).length,nextDue,publication:ended?'非公開':data.publication==='published'?'公開中':data.publication==='suspended'?'一時停止中':'非公開',contractLabel:!contract?'契約未成立':ended?'契約終了':contract.state==='pending'?'申込手続き中':contract.state==='cancellation_requested'?'解約申請済み':'契約中'};
}


