import {createHmac,timingSafeEqual} from 'node:crypto';
/** Verify raw bytes before JSON parsing; duplicate event IDs are subsequently claimed in Postgres. */
export function verifyStripeTestWebhook(raw:Uint8Array,signature:string,secret:string,nowSeconds:number){
 if(!/^whsec_[A-Za-z0-9]+$/.test(secret)||raw.length>1_000_000||!Number.isFinite(nowSeconds)||signature.length>4096)throw Error('STRIPE_WEBHOOK_INVALID');
 const fields=signature.split(',').map(v=>v.trim().split('=')),timestamps=fields.filter(v=>v[0]==='t'),sigs=fields.filter(v=>v[0]==='v1').map(v=>v[1]);
 if(timestamps.length!==1||!/^\d+$/.test(timestamps[0][1])||Math.abs(nowSeconds-Number(timestamps[0][1]))>300)throw Error('STRIPE_WEBHOOK_STALE');
 const expected=createHmac('sha256',secret).update(timestamps[0][1]+'.').update(raw).digest();
 if(!sigs.some(v=>/^[a-f0-9]{64}$/.test(v)&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw Error('STRIPE_WEBHOOK_SIGNATURE');
 const event:unknown=JSON.parse(Buffer.from(raw).toString('utf8'));
 if(!event||typeof event!=='object'||Array.isArray(event))throw Error('STRIPE_TEST_OBJECT_REQUIRED');
 const result=event as Record<string,unknown>;
 if(result.livemode!==false||typeof result.id!=='string'||!/^evt_[A-Za-z0-9]+$/.test(result.id))throw Error('STRIPE_TEST_OBJECT_REQUIRED');
 return result;
}
