const {test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./load-ts.cjs'),id='11111111-1111-4111-8111-111111111111';
function fixture({role='owner',fresh=true,error=null}={}){const calls=[],m=load('src/app/api/service-ledger/[siteId]/domain/route.ts',{'@/lib/service-ledger/config':{ledgerPreviewEnabled:()=>true},'@/lib/service-ledger/server':{requireLedgerHpAccess:async()=>({user:{id},role,db:{rpc:async(name,args)=>{calls.push({name,args});return{data:{saved:true,requestId:id,siteId:'synthetic',revision:1,purchaseAuthorized:false},error};}}})},'@/lib/service-ledger/owner-server':{requireFreshLedgerOwner:async()=>{if(!fresh)throw Error('STALE');return{user:{id},reauthenticatedAt:'2026-12-02T01:00:00Z',sessionId:id};}},'@/lib/api/operator-input':{readOperatorJson:async r=>r.json(),OperatorInputError:class extends Error{}},'@/lib/customer/server':{CustomerAccessError:class extends Error{constructor(status){super();this.status=status}}}});return{m,calls};}
const context={params:Promise.resolve({siteId:'synthetic'})},body={action:'request',data:{contractId:id,reason:'Synthetic request'},requestId:id,revision:0},request=b=>new Request('https://preview.invalid',{method:'POST',body:JSON.stringify(b)});
test('domain API requires scoped owner and fresh proof, pins actor/session and never accepts provider operations',async()=>{for(const role of ['staff','customer']){const f=fixture({role});assert.equal((await f.m.POST(request(body),context)).status,403);assert.equal(f.calls.length,0);}const stale=fixture({fresh:false});assert.equal((await stale.m.POST(request(body),context)).status,503);assert.equal(stale.calls.length,0);const f=fixture();assert.equal((await f.m.POST(request(body),context)).status,200);assert.equal(f.calls[0].name,'sales_domain_command_v1');assert.equal(f.calls[0].args.p_actor,id);assert.equal(f.calls[0].args.p_session,id);for(const b of [{...body,actor:'foreign'},{...body,action:'purchase'},{...body,revision:-1}])assert.equal((await f.m.POST(request(b),context)).status,400);});
test('domain API distinguishes conflict and unknown without fake saved result or provider authorization',async()=>{assert.equal((await fixture({error:{code:'PT409'}}).m.POST(request(body),context)).status,409);const r=await fixture({error:{code:'NETWORK'}}).m.POST(request(body),context);assert.equal(r.status,503);assert.equal((await r.json()).outcome,'unknown');});
test('verified custom domain routing rejects another store and failed lookup',async()=>{
 const flags=['SALES_PUBLIC_CONTRACT_GATE_ENABLED','SALES_DOMAIN_CONNECTION_ENABLED','NEXT_PUBLIC_APP_URL'];
 const previous=flags.map(key=>process.env[key]);
 const site={id:'synthetic-domain-qa',storeSlug:'domain-qa'};
 let error=null;
 try{
  process.env.SALES_PUBLIC_CONTRACT_GATE_ENABLED='true';
  process.env.SALES_DOMAIN_CONNECTION_ENABLED='true';
  process.env.NEXT_PUBLIC_APP_URL='https://preview.example.invalid';
  const domain=load('src/lib/stores/domain-connection-preview.ts',{
   '@/lib/service-ledger/config':{ledgerPreviewEnabled:()=>true},
   '@/lib/supabase/admin':{createAdminDbClient:()=>({rpc:async()=>({error,data:{siteId:site.id,slug:site.storeSlug,domain:'fixture.com'}})})},
  });
  assert.deepEqual(await domain.verifiedDomainRoute({siteId:site.id}),{siteId:site.id,slug:site.storeSlug,domain:'fixture.com'});
  assert.equal(await domain.verifiedDomainRoute({domain:'wrong.com'}),null);
  assert.equal(await domain.domainHostAllowsSite('fixture.com',site),true);
  assert.equal(await domain.domainHostAllowsSite('fixture.com',{...site,id:'synthetic-other'}),false);
  error={code:'UNAVAILABLE'};
  assert.equal(await domain.domainHostAllowsSite('fixture.com',site),false);
 }finally{
  flags.forEach((key,index)=>{if(previous[index]===undefined)delete process.env[key];else process.env[key]=previous[index];});
 }
});
test('registrar policy restrictions do not count as unavailable candidates',async()=>{
 const {checkApprovedRegistrarCandidatesV1}=load('src/lib/service-ledger/cloudflare-registrar-check-v1.ts');
 const domains=['first-fixture.com','second-fixture.com','third-fixture.com'];
 const fetcher=async()=>Response.json({success:true,result:{domains:domains.map((name,i)=>({
  name,registrable:false,reason:['domain_unavailable','extension_not_supported_via_api','domain_premium'][i],
 }))}});
 const result=await checkApprovedRegistrarCandidatesV1('a'.repeat(32),'fixture-token',domains,fetcher);
 assert.deepEqual(result.map(item=>item.status),['unavailable','review','review']);
});
