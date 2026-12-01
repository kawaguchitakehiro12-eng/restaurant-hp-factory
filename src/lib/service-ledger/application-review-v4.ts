import {validatePrice} from './policy';
import type {PriceSnapshot} from './model';
type Legal={version:string;text:string;sha256:string};
export type ApplicationReviewV4={draftRevision:number;offer:{id:string;version:string;testOnly:true;price:PriceSnapshot;terms:Legal;privacy:Legal}|null;cardState:string;contractEstablished:false};
/** Explicit public projection: never forward raw setup/customer/method IDs or provider keys. */
export function projectApplicationReviewV4(raw:unknown):ApplicationReviewV4{
 if(!raw||typeof raw!=='object')throw Error('APPLICATION_REVIEW_INVALID');
 const c=raw as Record<string,unknown>,offer=c.offer as Record<string,unknown>|null,setup=c.setup as {state?:unknown}|null;
 if(!Number.isSafeInteger(c.draftRevision)||Number(c.draftRevision)<1||c.completed||c.contractEstablished===true)throw Error('APPLICATION_REVIEW_INVALID');
 const legal=(value:unknown):Legal=>{const v=value as Legal|null;if(!v||typeof v.version!=='string'||v.version.length>100||typeof v.text!=='string'||new TextEncoder().encode(v.text).length>200000||typeof v.sha256!=='string'||!/^[a-f0-9]{64}$/.test(v.sha256))throw Error('APPLICATION_REVIEW_INVALID');return{version:v.version,text:v.text,sha256:v.sha256};};
 let visible:ApplicationReviewV4['offer']=null;
 if(offer){const p=offer.price as PriceSnapshot;validatePrice(p);if(offer.testOnly!==true||typeof offer.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(offer.id)||typeof offer.version!=='string')throw Error('APPLICATION_REVIEW_INVALID');visible={id:offer.id,version:offer.version,testOnly:true,price:{netYen:p.netYen,taxYen:p.taxYen,taxBps:p.taxBps,grossYen:p.grossYen,version:p.version},terms:legal(offer.terms),privacy:legal(offer.privacy)};}
 const states=['customer_due','customer_processing','customer_unknown','setup_due','setup_processing','setup_unknown','created','verified'];
 if(setup&&!states.includes(String(setup.state)))throw Error('APPLICATION_REVIEW_INVALID');
 const state=setup?String(setup.state):typeof c.cardState==='string'?c.cardState:'not_started';if(state!=='not_started'&&!states.includes(state))throw Error('APPLICATION_REVIEW_INVALID');
 return{draftRevision:Number(c.draftRevision),offer:visible,cardState:state,contractEstablished:false};
}
