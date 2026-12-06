import 'server-only';
import {randomUUID} from 'node:crypto';
import type {StripeTestPayments} from './stripe-test';

export type SetupSessionV4={id:string;application_id:string;site_id:string;customer_id:string;actor_id:string;state:'customer_due'|'customer_processing'|'customer_unknown'|'setup_due'|'setup_processing'|'setup_unknown'|'created'|'verified';customer_ref:string|null;setup_ref:string|null;customer_key:string;setup_key:string;revision:number};
type Command='read'|'claim_customer'|'customer_ok'|'customer_unknown'|'claim_setup'|'setup_ok'|'setup_unknown'|'verified';
export type SetupRepositoryV4={command(action:Command,data:Record<string,unknown>,revision:number|null,requestId:string):Promise<{session:SetupSessionV4;replayed:boolean}>};
export type SetupContextV4={actorId:string;applicationId:string;sessionId:string;hpId:string;customerAccountId:string};
const uuid=(v:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
/** IDs/actor are pinned by the authenticated server, never an unverified card-proof request. */
export class SetupCoordinatorV4{
 constructor(private context:SetupContextV4,private repository:SetupRepositoryV4,private stripe:Pick<StripeTestPayments,'createCustomer'|'createCardSetup'|'retrieveCardSetup'|'verifyCardSetup'|'cardDetails'>){
  if(![context.actorId,context.applicationId,context.sessionId].every(uuid)||!/^[A-Za-z0-9_-]{1,100}$/.test(context.hpId)||!/^[A-Za-z0-9_-]{1,120}$/.test(context.customerAccountId))throw Error('SETUP_CONTEXT_INVALID');
 }
 private validate(s:SetupSessionV4){if(!s||s.id!==this.context.sessionId||s.application_id!==this.context.applicationId||s.actor_id!==this.context.actorId||s.site_id!==this.context.hpId||s.customer_id!==this.context.customerAccountId||!uuid(s.customer_key)||!uuid(s.setup_key)||!Number.isSafeInteger(s.revision)||s.revision<1)throw Error('SETUP_DATABASE_BINDING_INVALID');return s;}
 private async command(action:Command,s:SetupSessionV4|null,data:Record<string,unknown>={}){const result=await this.repository.command(action,data,s?.revision??null,randomUUID());if(!result||typeof result.replayed!=='boolean')throw Error('SETUP_RECEIPT_UNKNOWN');return{...result,session:this.validate(result.session)};}
 private async unknown(action:'customer_unknown'|'setup_unknown',s:SetupSessionV4):Promise<never>{try{await this.command(action,s);}catch{/* A failed receipt stays processing; no provider redispatch. */}throw Error('SETUP_RESULT_UNKNOWN_RECONCILE_REQUIRED');}
 async start(){
  let s=(await this.command('read',null)).session;
  if(s.state==='verified')return{sessionId:s.id,state:'verified' as const};
  if(s.state==='customer_due'){
   const claim=await this.command('claim_customer',s);s=claim.session;if(claim.replayed||s.state!=='customer_processing')throw Error('SETUP_DISPATCH_NOT_CLAIMED');
   let customer:string;try{customer=(await this.stripe.createCustomer(s.customer_id,'saku:customer:'+s.customer_key)).customerId;}catch{return this.unknown('customer_unknown',s);}
   try{s=(await this.command('customer_ok',s,{customerId:customer})).session;}catch{throw Error('SETUP_RESULT_UNKNOWN_RECONCILE_REQUIRED');}
  }
  if(s.state==='setup_due'){
   if(!s.customer_ref)throw Error('SETUP_DATABASE_BINDING_INVALID');
   const claim=await this.command('claim_setup',s);s=claim.session;if(claim.replayed||s.state!=='setup_processing'||!s.customer_ref)throw Error('SETUP_DISPATCH_NOT_CLAIMED');
   let setup:Record<string,unknown>;try{setup=await this.stripe.createCardSetup(s.customer_ref,s.site_id,'saku:setup:'+s.setup_key);}catch{return this.unknown('setup_unknown',s);}
   // Only persist the provider ID. Never put client_secret in database receipts/history.
   try{s=(await this.command('setup_ok',s,{setupId:setup.id})).session;}catch{throw Error('SETUP_RESULT_UNKNOWN_RECONCILE_REQUIRED');}
   return this.presentation(s,setup);
  }
  if(s.state==='created'){
   if(!s.setup_ref||!s.customer_ref)throw Error('SETUP_DATABASE_BINDING_INVALID');
   return this.presentation(s,await this.stripe.retrieveCardSetup(s.setup_ref,s.customer_ref,s.site_id));
  }
  throw Error('SETUP_RESULT_UNKNOWN_RECONCILE_REQUIRED');
 }
 private presentation(s:SetupSessionV4,setup:Record<string,unknown>){
  if(setup.id!==s.setup_ref||setup.customer!==s.customer_ref||setup.livemode!==false||setup.object!=='setup_intent'||(setup.metadata as Record<string,unknown>|undefined)?.hp_id!==s.site_id)throw Error('SETUP_PROVIDER_BINDING_INVALID');
  if(setup.status==='succeeded')return{sessionId:s.id,state:'verification_required' as const};
  if(!['requires_payment_method','requires_confirmation','requires_action'].includes(String(setup.status)))throw Error('SETUP_PROVIDER_NOT_READY');
  if(typeof setup.client_secret!=='string'||!setup.client_secret.startsWith(s.setup_ref+'_secret_')||!/^seti_[A-Za-z0-9]+_secret_[A-Za-z0-9]+$/.test(setup.client_secret)||setup.client_secret.length>300)throw Error('SETUP_CLIENT_SECRET_UNAVAILABLE');
  // This transient value may only be returned to the authenticated card-registration UI, no-store.
  return{sessionId:s.id,state:'requires_card' as const,clientSecret:setup.client_secret};
 }
 async verify(){
  const s=(await this.command('read',null)).session;
  if(s.state==='verified')return{sessionId:s.id,state:'verified' as const};
  if(s.state!=='created'||!s.customer_ref||!s.setup_ref)throw Error('SETUP_NOT_READY_FOR_VERIFICATION');
  const proof=await this.stripe.verifyCardSetup(s.setup_ref,s.customer_ref,s.site_id),card=await this.stripe.cardDetails(proof.methodId,s.customer_ref);
  const saved=await this.command('verified',s,{methodId:proof.methodId,card:{brand:card.brand,last4:card.last4,expiryMonth:card.expiryMonth,expiryYear:card.expiryYear}});
  if(saved.session.state!=='verified')throw Error('SETUP_RECEIPT_UNKNOWN');return{sessionId:s.id,state:'verified' as const};
 }
}
