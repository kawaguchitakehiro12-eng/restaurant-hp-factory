import {verifyStripeTestWebhook} from './stripe-test-webhook';

const eventObjects={
 'setup_intent.succeeded':'setup_intent',
 'setup_intent.setup_failed':'setup_intent',
 'payment_intent.processing':'payment_intent',
 'payment_intent.requires_action':'payment_intent',
 'payment_intent.succeeded':'payment_intent',
 'payment_intent.payment_failed':'payment_intent',
 'refund.created':'refund',
 'refund.updated':'refund',
 'refund.failed':'refund',
} as const;
const ids={setup_intent:/^seti_[A-Za-z0-9]+$/,payment_intent:/^pi_[A-Za-z0-9]+$/,refund:/^re_[A-Za-z0-9]+$/};
type EventType=keyof typeof eventObjects;
export function sandboxReceiptType(type:unknown,id:unknown):type is EventType{
 return typeof type==='string'&&Object.hasOwn(eventObjects,type)&&typeof id==='string'&&
  id.length<=110&&ids[eventObjects[type as EventType]].test(id);
}

/** Minimal receipt for a future event ledger. Authoritative object details require provider readback. */
export function readStripeSandboxEvent(raw:Uint8Array,signature:string,secret:string,nowSeconds:number){
 const event=verifyStripeTestWebhook(raw,signature,secret,nowSeconds);
 if(event.object!=='event'||event.account!==undefined||event.context!==undefined
  ||typeof event.type!=='string'||!Object.hasOwn(eventObjects,event.type))throw Error('STRIPE_SANDBOX_EVENT_UNSUPPORTED');
 const type=event.type as EventType;
 const kind=eventObjects[type];
 const payload=(event.data as {object?:Record<string,unknown>}|undefined)?.object;
 if(!payload||payload.object!==kind||typeof payload.id!=='string'||!ids[kind].test(payload.id)
  ||(kind!=='refund'&&payload.livemode!==false)||(kind==='refund'&&payload.livemode!==undefined&&payload.livemode!==false)){
  throw Error('STRIPE_SANDBOX_EVENT_OBJECT_INVALID');
 }
 return {eventId:event.id as string,type,kind,objectId:payload.id};
}
