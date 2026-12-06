const {test}=require('node:test');
const assert=require('node:assert/strict');
const {renderToStaticMarkup}=require('react-dom/server');
const {load}=require('./load-ts.cjs');

async function render({data=null,error=null,denied=false}={}){
 const calls=[];
 const {ImageRecoveryStatus}=load('src/components/admin/ImageRecoveryStatus.tsx',{
  '@/lib/service-ledger/owner-server':{async requireFreshLedgerOwner(){
   if(denied)throw Error('reauthentication required');
   return {user:{id:'synthetic-owner'},reauthenticatedAt:'2026-12-04T05:10:00Z',sessionId:'synthetic-session',
    db:{async rpc(name,params){calls.push({name,params});return {data,error};}}};
  }},
 });
 return {html:renderToStaticMarkup(await ImageRecoveryStatus()),calls};
}

test('image recovery status reads one owner-scoped receipt and displays an unknown result',async()=>{
 const id='12345678-1234-4123-8123-123456789abc';
 const {html,calls}=await render({data:{id,kind:'restore',state:'unknown',createdAt:'2026-12-04T05:09:00Z'}});
 assert.match(html,/復元 結果不明/);
 assert.match(html,new RegExp(id));
 assert.equal(calls.length,1);
 assert.equal(calls[0].name,'sales_image_recovery_status_v1');
 assert.equal(calls[0].params.p_actor,'synthetic-owner');
});

test('failure and invalid responses never appear as an empty recovery queue',async()=>{
 const denied=await render({denied:true});
 assert.equal(denied.calls.length,0);
 for(const result of [denied,await render({error:{code:'unavailable'}}),await render({data:{}})]){
  assert.match(result.html,/排他状態を確認できません/);
  assert.doesNotMatch(result.html,/処理はありません/);
 }
 assert.match((await render()).html,/処理はありません/);
});
