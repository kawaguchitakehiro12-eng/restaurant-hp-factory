import 'server-only';
import type {StripeTestPayments} from './stripe-test';

type Binding={changeId:string;siteId:string;customerRef:string;setupRef:string};

/** All identifiers come from the authenticated, durable card-change reservation. */
export async function verifyCardChangeProof(stripe:Pick<StripeTestPayments,'retrieveCardSetup'|'cardDetails'>,binding:Binding){
 const setup=await stripe.retrieveCardSetup(binding.setupRef,binding.customerRef,binding.siteId);
 const metadata=setup.metadata as Record<string,unknown>|undefined;
 if(setup.id!==binding.setupRef||setup.customer!==binding.customerRef||setup.livemode!==false||
  setup.object!=='setup_intent'||setup.status!=='succeeded'||metadata?.hp_id!==binding.siteId||
  metadata.card_change_id!==binding.changeId||typeof setup.payment_method!=='string'||
  !/^pm_[A-Za-z0-9]+$/.test(setup.payment_method))throw Error('CARD_CHANGE_PROOF_MISMATCH');
 const method=await stripe.cardDetails(setup.payment_method,binding.customerRef);
 return {methodId:method.methodId,card:{brand:method.brand,last4:method.last4,
  expiryMonth:method.expiryMonth,expiryYear:method.expiryYear}};
}
