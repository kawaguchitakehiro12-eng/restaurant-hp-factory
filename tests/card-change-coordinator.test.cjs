const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./load-ts.cjs');
const {CardChangeCoordinator}=load('src/lib/service-ledger/card-change-coordinator.ts');

test('card change claims once, resumes without another create, and binds only verified proof',async()=>{
 const scope={actorId:'actor',siteId:'synthetic-a',contractId:'contract',customerRef:'cus_fixture',
  changeId:'11111111-1111-4111-8111-111111111111'};
 let state={...scope,status:'reserved',setupRef:null};
 const move=(status,setupRef=state.setupRef)=>state={...state,status,setupRef};
 let calls=0,providerStatus='requires_payment_method',fail=false;
 const setup=()=>({id:'seti_fixture',customer:scope.customerRef,livemode:false,object:'setup_intent',
  status:providerStatus,client_secret:'seti_fixture_secret_example',payment_method:'pm_fixture',
  metadata:{hp_id:scope.siteId,card_change_id:scope.changeId}});
 const repo={async read(){return state;},async claim(){return move('processing');},
  async saveSetup(_context,id){if(fail)throw Error('lost');return move('created',id);},
  async markUnknown(){move('unknown');},async bind(_context,id,proof){
   assert.equal(proof.methodId,'pm_fixture');assert.equal(id,'seti_fixture');return move('bound');
  }};
 const stripe={async createCardSetup(_customer,_site,key,id){
  assert.equal(state.status,'processing');assert.equal(key,'saku:card-change:'+scope.changeId);
  assert.equal(id,scope.changeId);calls++;return setup();
 },async retrieveCardSetup(){return setup();},async cardDetails(){return{methodId:'pm_fixture',brand:'visa',last4:'4242',expiryMonth:12,expiryYear:2030};}};
 const coordinator=new CardChangeCoordinator(scope,repo,stripe);
 assert.equal((await coordinator.start()).state,'requires_card');
 assert.equal((await coordinator.start()).state,'requires_card');
 assert.equal(calls,1);
 await assert.rejects(coordinator.verify(),/PROOF_MISMATCH/);
 providerStatus='succeeded';
 assert.equal((await coordinator.verify()).state,'verified');
 assert.equal((await coordinator.start()).state,'verified');
 move('reserved',null);fail=true;
 await assert.rejects(coordinator.start(),/RESULT_UNKNOWN/);
 await assert.rejects(coordinator.start(),/RESULT_UNKNOWN/);
 assert.equal(calls,2);
});
