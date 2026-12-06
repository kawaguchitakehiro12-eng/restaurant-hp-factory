import 'server-only';
import type {CardChangeContext,CardChangeRepository,CardChangeState} from './card-change-coordinator';
import {supportUuid} from './support-v1';

type ReceiptDb={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string}|null}>};
const states=['reserved','processing','unknown','created','bound'] as const;

function state(value:unknown):CardChangeState{
 const row=value as Record<string,unknown>|null;
 if(!row||!supportUuid(row.id)||!supportUuid(row.actor_id)||!supportUuid(row.contract_id)||
  typeof row.site_id!=='string'||typeof row.customer_ref!=='string'||!/^cus_[A-Za-z0-9]+$/.test(row.customer_ref)||
  !states.includes(row.status as CardChangeState['status'])||
  (row.setup_ref!==null&&(typeof row.setup_ref!=='string'||!/^seti_[A-Za-z0-9]+$/.test(row.setup_ref)))){
  throw Error('CARD_CHANGE_RECEIPT_INVALID');
 }
 return {actorId:row.actor_id,siteId:row.site_id,contractId:row.contract_id,customerRef:row.customer_ref,
  changeId:row.id,status:row.status as CardChangeState['status'],setupRef:row.setup_ref as string|null};
}

export function createCardChangeRepository(db:ReceiptDb){
 async function call(name:string,args:Record<string,unknown>){
  const {data,error}=await db.rpc(name,args);
  if(error)throw Error(error.code==='42501'?'CARD_CHANGE_DENIED':error.code==='PT409'||error.code==='23505'?'CARD_CHANGE_CONFLICT':'CARD_CHANGE_UNCONFIRMED');
  return {result:state(data),claimed:(data as {claimed?:unknown}).claimed===true};
 }
 const step=(context:CardChangeContext,action:string,extra:Record<string,unknown>={})=>call(
  'sales_card_change_step_v1',{p_actor:context.actorId,p_site:context.siteId,p_request:context.changeId,p_action:action,...extra},
 );
 const repo:CardChangeRepository={
  async read(context){return (await step(context,'read')).result;},
  async claim(context){const {result,claimed}=await step(context,'claim');return claimed?result:null;},
  async saveSetup(context,setupRef){return (await step(context,'save_setup',{p_setup:setupRef})).result;},
  async markUnknown(context){await step(context,'unknown');},
  async bind(context,setupRef,proof){return (await step(context,'bind',{
   p_setup:setupRef,p_method:proof.methodId,p_card:proof.card,
  })).result;},
 };
 return {repo,async context(actorId:string,siteId:string,changeId:string,reserve:boolean){
  const args={p_actor:actorId,p_site:siteId,p_request:changeId};
  const {result}=reserve?await call('sales_card_change_reserve_v1',args):
   await call('sales_card_change_step_v1',{...args,p_action:'read'});
  if(result.actorId!==actorId||result.siteId!==siteId||result.changeId!==changeId)throw Error('CARD_CHANGE_SCOPE');
  const {contractId,customerRef}=result;
  return {actorId,siteId,changeId,contractId,customerRef};
 }};
}
