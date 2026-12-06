const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./load-ts.cjs');
const {verifyCardChangeProof}=load('src/lib/service-ledger/card-change-proof.ts');

test('card change accepts only the Stripe proof bound to its own reservation',async()=>{
 const bound={changeId:'11111111-1111-4111-8111-111111111111',siteId:'synthetic-a',customerRef:'cus_fixture',setupRef:'seti_fixture'};
 const setup={object:'setup_intent',id:bound.setupRef,customer:bound.customerRef,livemode:false,status:'succeeded',
  payment_method:'pm_fixture',metadata:{hp_id:bound.siteId,card_change_id:bound.changeId}};
 const card={methodId:'pm_fixture',brand:'visa',last4:'4242',expiryMonth:12,expiryYear:2030};
 let reads=0;
 const adapter={async retrieveCardSetup(){return setup;},async cardDetails(id,customer){
  reads++;assert.equal(id,'pm_fixture');assert.equal(customer,'cus_fixture');return {...card,customerId:customer};
 }};
 for(const changes of [{changeId:'other'},{siteId:'other'},{customerRef:'cus_other'},{setupRef:'seti_other'}]){
  await assert.rejects(verifyCardChangeProof(adapter,{...bound,...changes}),/PROOF_MISMATCH/);
 }
 assert.equal(reads,0);
 assert.deepEqual(await verifyCardChangeProof(adapter,bound),{methodId:card.methodId,
  card:{brand:'visa',last4:'4242',expiryMonth:12,expiryYear:2030}});
});
