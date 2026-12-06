import 'server-only';
import {verifyCardChangeProof} from './card-change-proof';
import type {StripeTestPayments} from './stripe-test';

export type CardChangeContext={actorId:string;siteId:string;contractId:string;customerRef:string;changeId:string};
export type CardChangeState=CardChangeContext&{
 status:'reserved'|'processing'|'unknown'|'created'|'bound';
 setupRef:string|null;
};
type CardProof=Awaited<ReturnType<typeof verifyCardChangeProof>>;
export type CardChangeRepository={
 read(context:CardChangeContext):Promise<CardChangeState>;
 claim(context:CardChangeContext):Promise<CardChangeState|null>;
 saveSetup(context:CardChangeContext,setupRef:string):Promise<CardChangeState>;
 markUnknown(context:CardChangeContext):Promise<void>;
 bind(context:CardChangeContext,setupRef:string,proof:CardProof):Promise<CardChangeState>;
};
type Stripe=Pick<StripeTestPayments,'createCardSetup'|'retrieveCardSetup'|'cardDetails'>;

/** The repository commits the dispatch claim before Stripe can create anything. */
export class CardChangeCoordinator{
 constructor(private context:CardChangeContext,private repository:CardChangeRepository,private stripe:Stripe){}

 private check(state:CardChangeState){
  if(Object.entries(this.context).some(([key,value])=>state[key as keyof CardChangeContext]!==value)||
   (state.setupRef!==null&&!/^seti_[A-Za-z0-9]+$/.test(state.setupRef)))throw Error('CARD_CHANGE_SCOPE');
  return state;
 }

 async start(allowCreate=true){
  let state=this.check(await this.repository.read(this.context));
  if(state.status==='bound')return {state:'verified' as const};
  let setup:Record<string,unknown>;
  if(state.status==='reserved'){
   if(!allowCreate)throw Error('CARD_CHANGE_SETUP_NOT_READY');
   const claim=await this.repository.claim(this.context);
   if(!claim||this.check(claim).status!=='processing')throw Error('CARD_CHANGE_NOT_CLAIMED');
   try{
    setup=await this.stripe.createCardSetup(state.customerRef,state.siteId,'saku:card-change:'+state.changeId,state.changeId);
    if(typeof setup.id!=='string'||!/^seti_[A-Za-z0-9]+$/.test(setup.id))throw Error('CARD_CHANGE_SETUP_ID');
    state=this.check(await this.repository.saveSetup(this.context,setup.id));
   }catch{
    await this.repository.markUnknown(this.context).catch(()=>{});
    throw Error('CARD_CHANGE_RESULT_UNKNOWN');
   }
  }else if(state.status==='created'&&state.setupRef){
   setup=await this.stripe.retrieveCardSetup(state.setupRef,state.customerRef,state.siteId);
  }else throw Error('CARD_CHANGE_RESULT_UNKNOWN');
  if(state.status!=='created'||setup.id!==state.setupRef||setup.customer!==state.customerRef||
   setup.livemode!==false||setup.object!=='setup_intent'||
   (setup.metadata as Record<string,unknown>|undefined)?.card_change_id!==state.changeId)throw Error('CARD_CHANGE_SETUP_MISMATCH');
  if(setup.status==='succeeded')return {state:'verification_required' as const};
  if(!['requires_payment_method','requires_confirmation','requires_action'].includes(String(setup.status))||
   typeof setup.client_secret!=='string'||!new RegExp('^'+state.setupRef+'_secret_[A-Za-z0-9]{1,200}$').test(setup.client_secret)){
   throw Error('CARD_CHANGE_SETUP_NOT_READY');
  }
  return {state:'requires_card' as const,clientSecret:setup.client_secret};
 }

 async verify(){
  const state=this.check(await this.repository.read(this.context));
  if(state.status==='bound')return {state:'verified' as const};
  if(state.status!=='created'||!state.setupRef)throw Error('CARD_CHANGE_SETUP_NOT_READY');
  const proof=await verifyCardChangeProof(this.stripe,{...state,setupRef:state.setupRef});
  const saved=this.check(await this.repository.bind(this.context,state.setupRef,proof));
  if(saved.status!=='bound'||saved.setupRef!==state.setupRef)throw Error('CARD_CHANGE_RESULT_UNKNOWN');
  return {state:'verified' as const};
 }
}
